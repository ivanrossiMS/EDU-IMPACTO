'use client'

import { isPlayMuted } from '@/lib/impacto-play/soundEffects'
import { triggerHaptic } from '@/lib/utils/haptics'
import {
  CONCRETE_GEO_MUSIC_TRACK_IDS,
  DEFAULT_GEO_MUSIC_TRACK_ID,
  normalizeGeoMusicTrackId,
  type GeoConcreteMusicTrackId,
  type GeoMusicTrackId,
} from './types'

export type GeoMusicMode = 'lobby' | 'explore' | 'urgent' | 'reveal'

const MUSIC_MUTE_KEY = 'impacto_geoguess_music_muted'

let geoCtx: AudioContext | null = null
let musicGain: GainNode | null = null
let musicFilter: BiquadFilterNode | null = null
let shakerNoiseBuffer: AudioBuffer | null = null
let musicTimer: ReturnType<typeof setInterval> | null = null
let musicStep = 0
let musicMode: GeoMusicMode = 'lobby'
let activeTrackSetting: GeoMusicTrackId = DEFAULT_GEO_MUSIC_TRACK_ID
let resolvedConcreteTrack: GeoConcreteMusicTrackId | null = null
let lastRandomPick: GeoConcreteMusicTrackId | null = null
let currentIntervalMs = 460
let isPreviewMode = false

function getCtx(bypassMute = false): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!bypassMute && isPlayMuted()) return null
  try {
    if (!geoCtx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (Ctx) geoCtx = new Ctx()
    }
    if (geoCtx && geoCtx.state === 'suspended') {
      void geoCtx.resume().catch(() => {})
    }
    return geoCtx
  } catch {
    return null
  }
}

function getMusicBus(ctx: AudioContext, cutoffHz = 3000): AudioNode {
  if (!musicGain || !musicFilter) {
    musicFilter = ctx.createBiquadFilter()
    musicFilter.type = 'lowpass'
    musicFilter.Q.value = 0.7
    musicGain = ctx.createGain()
    musicGain.gain.setValueAtTime(1, ctx.currentTime)
    musicGain.connect(musicFilter)
    musicFilter.connect(ctx.destination)
  }
  const now = ctx.currentTime
  try {
    musicFilter.frequency.cancelScheduledValues(now)
    musicFilter.frequency.setTargetAtTime(cutoffHz, now, 0.08)
    musicGain.gain.cancelScheduledValues(now)
    musicGain.gain.setTargetAtTime(1, now, 0.025)
  } catch {}
  return musicGain
}

function musicNote(
  ctx: AudioContext,
  bus: AudioNode,
  freq: number,
  dur: number,
  type: OscillatorType = 'sine',
  vol = 0.025,
  delay = 0,
  opts?: { attack?: number; detune?: number }
) {
  try {
    const t0 = ctx.currentTime + delay
    const attack = opts?.attack ?? 0.015
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(40, freq), t0)
    if (opts?.detune) osc.detune.setValueAtTime(opts.detune, t0)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + attack)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + Math.max(attack + 0.02, dur))
    osc.connect(g)
    g.connect(bus)
    osc.start(t0)
    osc.stop(t0 + dur + 0.04)
  } catch {}
}

function musicPluck(
  ctx: AudioContext,
  bus: AudioNode,
  freq: number,
  dur: number,
  vol = 0.026,
  delay = 0
) {
  musicNote(ctx, bus, freq, dur, 'sine', vol, delay, { attack: 0.006 })
  musicNote(ctx, bus, freq * 3, Math.min(0.09, dur * 0.35), 'triangle', vol * 0.24, delay, {
    attack: 0.004,
  })
}

function musicKick(ctx: AudioContext, bus: AudioNode, vol = 0.055, delay = 0) {
  try {
    const t0 = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(112, t0)
    osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.12)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14)
    osc.connect(g)
    g.connect(bus)
    osc.start(t0)
    osc.stop(t0 + 0.16)
  } catch {}
}

function getShakerBuffer(ctx: AudioContext): AudioBuffer {
  if (shakerNoiseBuffer && shakerNoiseBuffer.sampleRate === ctx.sampleRate) {
    return shakerNoiseBuffer
  }
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.12))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1
  }
  shakerNoiseBuffer = buf
  return buf
}

function musicShaker(ctx: AudioContext, bus: AudioNode, vol = 0.014, delay = 0, dur = 0.055) {
  try {
    const t0 = ctx.currentTime + delay
    const src = ctx.createBufferSource()
    src.buffer = getShakerBuffer(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(6500, t0)
    bp.Q.setValueAtTime(1.8, t0)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    src.connect(bp)
    bp.connect(g)
    g.connect(bus)
    src.start(t0)
    src.stop(t0 + dur + 0.02)
  } catch {}
}

function tone(
  freq: number,
  dur: number,
  type: OscillatorType = 'sine',
  vol = 0.08,
  delay = 0
) {
  const ctx = getCtx()
  if (!ctx) return
  try {
    const t0 = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(40, freq), t0)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + dur + 0.03)
  } catch {}
}

function sweep(from: number, to: number, dur: number, type: OscillatorType = 'sine', vol = 0.08, delay = 0) {
  const ctx = getCtx()
  if (!ctx) return
  try {
    const t0 = ctx.currentTime + delay
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(40, from), t0)
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.04)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(g)
    g.connect(ctx.destination)
    osc.start(t0)
    osc.stop(t0 + dur + 0.03)
  } catch {}
}

export function isGeoMusicMuted(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(MUSIC_MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setGeoMusicMuted(muted: boolean) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(MUSIC_MUTE_KEY, muted ? '1' : '0')
  } catch {}
  if (muted) stopGeoMusic()
}

interface GeoMusicComposition {
  stepMs: number
  urgentStepMs: number
  filterCutoff: number
  playStep: (ctx: AudioContext, bus: AudioNode, step: number, mode: GeoMusicMode) => void
}

// 1. Horizonte Clássico — Cadd9 - Am7 - Fmaj7 - G6
const CLASSIC_PROGRESSION = [
  [261.63, 329.63, 392.0, 587.33],
  [220.0, 261.63, 329.63, 392.0],
  [174.61, 220.0, 261.63, 329.63],
  [196.0, 246.94, 329.63, 392.0],
]

// 2. Expedição Lo-Fi — Dm9 - G13 - Cmaj9 - A7 (84 BPM)
const LOFI_CHORDS = [
  [293.66, 349.23, 440.0, 523.25, 659.25],
  [246.94, 349.23, 392.0, 440.0, 659.25],
  [261.63, 329.63, 392.0, 493.88, 587.33],
  [220.0, 277.18, 329.63, 392.0, 523.25],
]
const LOFI_BASS = [146.83, 196.0, 130.81, 110.0]
const LOFI_MELODY: Array<number | null> = [
  659.25, null, 587.33, 523.25, null, 440.0, null, 523.25,
  587.33, null, null, 493.88, 440.0, null, 392.0, null,
  523.25, null, 659.25, null, 587.33, null, 493.88, 440.0,
  392.0, null, 440.0, 523.25, null, 587.33, null, null,
]

// 3. Atlas Eletrônico — Em - C - G - D (118 BPM Synthwave)
const SYNTH_BASS = [82.41, 65.41, 98.0, 73.42]
const SYNTH_CHORDS = [
  [164.81, 246.94, 329.63, 392.0],
  [130.81, 196.0, 261.63, 329.63],
  [196.0, 246.94, 293.66, 392.0],
  [146.83, 220.0, 293.66, 369.99],
]
const SYNTH_HOOK: Array<number | null> = [
  659.25, null, 587.33, 493.88, 659.25, null, 783.99, 659.25,
  523.25, null, 493.88, 392.0, 523.25, null, 659.25, 587.33,
  783.99, null, 739.99, 587.33, 493.88, null, 587.33, 739.99,
  739.99, null, 659.25, 587.33, 440.0, 587.33, 659.25, null,
]

// 4. Brisa Tropical — Fmaj7 - G6 - Em7 - Am7 (108 BPM Bossa & Marimba)
const TROPICAL_CHORDS = [
  [349.23, 440.0, 523.25, 659.25],
  [392.0, 493.88, 587.33, 659.25],
  [329.63, 392.0, 493.88, 587.33],
  [220.0, 329.63, 392.0, 493.88],
]
const TROPICAL_BASS = [
  [174.61, 130.81],
  [196.0, 146.83],
  [164.81, 123.47],
  [110.0, 164.81],
]
const TROPICAL_MARIMBA: Array<number | null> = [
  659.25, null, 523.25, 587.33, null, 659.25, 783.99, null,
  659.25, 587.33, null, 493.88, null, 587.33, 659.25, null,
  587.33, null, 493.88, 523.25, null, 587.33, 659.25, null,
  523.25, 440.0, null, 392.0, 440.0, null, 523.25, null,
]

// 5. Trilha Épica — Dm - Bb - F - C (100 BPM Orquestral)
const EPIC_CHORDS = [
  [146.83, 220.0, 293.66, 349.23],
  [116.54, 174.61, 233.08, 293.66],
  [174.61, 220.0, 261.63, 349.23],
  [130.81, 196.0, 261.63, 329.63],
]
const EPIC_FANFARE: Array<number | null> = [
  440.0, null, null, 523.25, 587.33, null, 523.25, null,
  587.33, null, 698.46, null, 659.25, null, 523.25, null,
  698.46, null, null, 659.25, 587.33, null, 440.0, null,
  523.25, null, 587.33, null, 659.25, null, 523.25, null,
]

// 6. Pixel Explorer — G - D - Em - C (136 BPM Chiptune Retrô)
const PIXEL_BASS = [98.0, 73.42, 82.41, 65.41]
const PIXEL_CHORDS = [
  [392.0, 493.88, 587.33],
  [293.66, 369.99, 440.0],
  [329.63, 392.0, 493.88],
  [261.63, 329.63, 392.0],
]
const PIXEL_LEAD: Array<number | null> = [
  587.33, 783.99, 659.25, 783.99, 987.77, null, 783.99, 587.33,
  739.99, null, 587.33, 739.99, 880.0, null, 739.99, 587.33,
  659.25, 783.99, 987.77, null, 783.99, 659.25, 587.33, 493.88,
  523.25, null, 659.25, 783.99, 659.25, 587.33, 523.25, null,
]

const GEO_MUSIC_COMPOSITIONS: Record<GeoConcreteMusicTrackId, GeoMusicComposition> = {
  horizonte_classico: {
    stepMs: 460,
    urgentStepMs: 360,
    filterCutoff: 3000,
    playStep(ctx, bus, step, mode) {
      const chord = CLASSIC_PROGRESSION[Math.floor(step / 4) % CLASSIC_PROGRESSION.length]
      const beat = step % 4
      const baseVol = mode === 'urgent' ? 0.032 : mode === 'reveal' ? 0.025 : 0.02

      if (beat === 0) {
        musicNote(ctx, bus, chord[0] / 2, 1.4, 'sine', baseVol * 1.15)
        musicNote(ctx, bus, chord[2], 1.1, 'triangle', baseVol * 0.45)
      }

      const arpNote = chord[beat % chord.length] * (mode === 'urgent' ? 2 : 1)
      musicNote(ctx, bus, arpNote, mode === 'urgent' ? 0.16 : 0.34, 'sine', baseVol * 0.9)

      if (mode === 'urgent' && beat % 2 === 1) {
        musicNote(ctx, bus, arpNote * 1.25, 0.09, 'triangle', baseVol * 0.7)
      }
    },
  },
  expedicao_lofi: {
    stepMs: 357,
    urgentStepMs: 295,
    filterCutoff: 1550,
    playStep(ctx, bus, step, mode) {
      const bar = Math.floor(step / 8) % LOFI_CHORDS.length
      const beat = step % 8
      const chord = LOFI_CHORDS[bar]
      const baseVol = mode === 'urgent' ? 0.024 : mode === 'reveal' ? 0.02 : 0.017

      if (beat === 0) {
        musicNote(ctx, bus, LOFI_BASS[bar], 2.1, 'sine', baseVol * 1.9, 0, { attack: 0.04 })
        chord.forEach((f, idx) => {
          musicNote(ctx, bus, f, 2.2, 'triangle', baseVol * 0.42, idx * 0.022, {
            attack: 0.055,
            detune: idx % 2 === 0 ? -4 : 4,
          })
        })
      } else if (beat === 5) {
        musicNote(ctx, bus, LOFI_BASS[bar] * 1.5, 0.6, 'sine', baseVol * 0.95, 0, { attack: 0.03 })
        musicNote(ctx, bus, chord[1], 0.85, 'triangle', baseVol * 0.32, 0, { attack: 0.04 })
        musicNote(ctx, bus, chord[3], 0.85, 'triangle', baseVol * 0.3, 0.015, { attack: 0.04 })
      }

      if (beat === 0 || (mode === 'urgent' && beat === 3) || beat === 4) {
        musicKick(ctx, bus, mode === 'urgent' ? 0.048 : 0.036)
      }
      if (beat === 2 || beat === 6 || (mode === 'urgent' && beat % 2 === 1)) {
        musicShaker(ctx, bus, mode === 'urgent' ? 0.013 : 0.009, 0.015, 0.065)
      }

      const mel = LOFI_MELODY[step % LOFI_MELODY.length]
      if (mel) {
        musicNote(ctx, bus, mel, 0.55, 'sine', baseVol * 0.95, 0.018, {
          attack: 0.03,
          detune: -2,
        })
      }
    },
  },
  atlas_eletronico: {
    stepMs: 254,
    urgentStepMs: 210,
    filterCutoff: 3400,
    playStep(ctx, bus, step, mode) {
      const bar = Math.floor(step / 8) % SYNTH_CHORDS.length
      const beat = step % 8
      const bassRoot = SYNTH_BASS[bar]
      const chord = SYNTH_CHORDS[bar]
      const baseVol = mode === 'urgent' ? 0.024 : mode === 'reveal' ? 0.02 : 0.018

      // Pulsing octave synth bass
      const bassFreq = beat % 2 === 0 ? bassRoot : bassRoot * 2
      musicNote(ctx, bus, bassFreq, 0.2, 'sawtooth', baseVol * 0.72, 0, { attack: 0.008 })
      musicNote(ctx, bus, bassRoot, 0.22, 'sine', baseVol * 0.95, 0, { attack: 0.008 })

      // Detuned retro pad swell on bar start
      if (beat === 0) {
        chord.forEach((f, idx) => {
          musicNote(ctx, bus, f, 1.85, 'triangle', baseVol * 0.34, 0, {
            attack: 0.09,
            detune: idx % 2 === 0 ? -6 : 6,
          })
        })
      }

      // Electronic pulse percussion
      if (beat === 0 || beat === 4 || (mode === 'urgent' && (beat === 2 || beat === 6))) {
        musicKick(ctx, bus, mode === 'urgent' ? 0.052 : 0.04)
      }
      if (beat % 2 === 1) {
        musicShaker(ctx, bus, mode === 'urgent' ? 0.015 : 0.01, 0, 0.042)
      }

      const hook = SYNTH_HOOK[step % SYNTH_HOOK.length]
      if (hook) {
        const oct = mode === 'urgent' ? 1.0 : 1.0
        musicNote(ctx, bus, hook * oct, 0.24, 'triangle', baseVol * 0.95, 0, { attack: 0.01 })
        musicNote(ctx, bus, hook * oct, 0.2, 'sawtooth', baseVol * 0.28, 0, {
          attack: 0.01,
          detune: 5,
        })
      }
    },
  },
  brisa_tropical: {
    stepMs: 278,
    urgentStepMs: 230,
    filterCutoff: 2700,
    playStep(ctx, bus, step, mode) {
      const bar = Math.floor(step / 8) % TROPICAL_CHORDS.length
      const beat = step % 8
      const chord = TROPICAL_CHORDS[bar]
      const bassPair = TROPICAL_BASS[bar]
      const baseVol = mode === 'urgent' ? 0.025 : mode === 'reveal' ? 0.021 : 0.019

      // Syncopated bossa bass
      if (beat === 0) musicNote(ctx, bus, bassPair[0], 0.65, 'sine', baseVol * 1.45, 0, { attack: 0.012 })
      if (beat === 3) musicNote(ctx, bus, bassPair[1], 0.45, 'sine', baseVol * 1.15, 0, { attack: 0.012 })
      if (beat === 6) musicNote(ctx, bus, bassPair[0] * 1.5, 0.35, 'sine', baseVol * 0.95, 0, { attack: 0.012 })

      // Bossa chord comping (syncopated)
      if (beat === 0 || beat === 3 || beat === 6) {
        chord.slice(0, 3).forEach((f, idx) => {
          musicPluck(ctx, bus, f, 0.28, baseVol * 0.42, idx * 0.01)
        })
      }

      // Soft shaker groove
      if (beat % 2 === 0 || mode === 'urgent') {
        musicShaker(ctx, bus, beat === 2 || beat === 6 ? 0.014 : 0.008, 0.01, 0.048)
      }

      // Marimba lead
      const mNote = TROPICAL_MARIMBA[step % TROPICAL_MARIMBA.length]
      if (mNote) {
        musicPluck(ctx, bus, mNote, 0.34, baseVol * 1.05)
      }
      if (mode === 'urgent' && beat % 4 === 2) {
        musicPluck(ctx, bus, chord[3], 0.16, baseVol * 0.55)
      }
    },
  },
  trilha_epica: {
    stepMs: 300,
    urgentStepMs: 245,
    filterCutoff: 2350,
    playStep(ctx, bus, step, mode) {
      const bar = Math.floor(step / 8) % EPIC_CHORDS.length
      const beat = step % 8
      const chord = EPIC_CHORDS[bar]
      const baseVol = mode === 'urgent' ? 0.025 : mode === 'reveal' ? 0.022 : 0.019

      // Warm orchestral strings/brass bed
      if (beat === 0) {
        musicNote(ctx, bus, chord[0] / 2, 2.2, 'sine', baseVol * 1.5, 0, { attack: 0.12 })
        chord.forEach((f, idx) => {
          musicNote(ctx, bus, f, 2.1, 'triangle', baseVol * 0.42, 0, {
            attack: 0.14,
            detune: idx % 2 === 0 ? -5 : 5,
          })
          musicNote(ctx, bus, f, 1.9, 'sawtooth', baseVol * 0.12, 0, {
            attack: 0.18,
            detune: idx % 2 === 0 ? 4 : -4,
          })
        })
      }

      // Timpani pulse
      if (beat === 0 || beat === 4 || (mode === 'urgent' && (beat === 2 || beat === 6))) {
        musicKick(ctx, bus, beat === 0 ? 0.056 : 0.036)
      }
      // Subtle rhythmic ostinato string pulse
      if (beat % 2 === 0 || mode === 'urgent') {
        musicNote(ctx, bus, chord[beat % 3 + 1], 0.22, 'triangle', baseVol * 0.36, 0, { attack: 0.025 })
      }

      // Heroic horn motif
      const fanf = EPIC_FANFARE[step % EPIC_FANFARE.length]
      if (fanf) {
        musicNote(ctx, bus, fanf, 0.72, 'triangle', baseVol * 0.95, 0, { attack: 0.06 })
        musicNote(ctx, bus, fanf, 0.68, 'sawtooth', baseVol * 0.2, 0, {
          attack: 0.08,
          detune: 4,
        })
      }
    },
  },
  pixel_explorer: {
    stepMs: 220,
    urgentStepMs: 180,
    filterCutoff: 4000,
    playStep(ctx, bus, step, mode) {
      const bar = Math.floor(step / 8) % PIXEL_CHORDS.length
      const beat = step % 8
      const bassRoot = PIXEL_BASS[bar]
      const chord = PIXEL_CHORDS[bar]
      const baseVol = mode === 'urgent' ? 0.017 : mode === 'reveal' ? 0.015 : 0.014

      // Classic triangle chiptune bassline
      const bassFreq = beat % 4 === 2 ? bassRoot * 1.5 : beat % 2 === 1 ? bassRoot * 2 : bassRoot
      musicNote(ctx, bus, bassFreq, 0.14, 'triangle', baseVol * 1.85, 0, { attack: 0.005 })

      // Sparkly quick arpeggio chord blips
      if (beat % 2 === 0) {
        const arpF = chord[(beat / 2) % chord.length]
        musicNote(ctx, bus, arpF, 0.11, 'square', baseVol * 0.24, 0, { attack: 0.004 })
      }

      // Bouncy retro melody
      const lead = PIXEL_LEAD[step % PIXEL_LEAD.length]
      if (lead) {
        musicNote(ctx, bus, lead, 0.14, 'square', baseVol * 0.34, 0, { attack: 0.004 })
        musicNote(ctx, bus, lead, 0.15, 'triangle', baseVol * 0.6, 0, { attack: 0.005 })
      }

      if (mode === 'urgent' && beat % 2 === 1) {
        musicShaker(ctx, bus, 0.009, 0, 0.03)
      }
    },
  },
}

function pickRandomConcreteTrack(): GeoConcreteMusicTrackId {
  const pool =
    CONCRETE_GEO_MUSIC_TRACK_IDS.length > 1 && lastRandomPick
      ? CONCRETE_GEO_MUSIC_TRACK_IDS.filter(id => id !== lastRandomPick)
      : CONCRETE_GEO_MUSIC_TRACK_IDS
  const chosen = pool[Math.floor(Math.random() * pool.length)] || 'horizonte_classico'
  lastRandomPick = chosen
  return chosen
}

function resolveConcreteTrack(setting: GeoMusicTrackId, forceNewRandom = false): GeoConcreteMusicTrackId | null {
  if (setting === 'silencio') return null
  if (setting === 'aleatorio') {
    if (forceNewRandom || !resolvedConcreteTrack) {
      resolvedConcreteTrack = pickRandomConcreteTrack()
    }
    return resolvedConcreteTrack
  }
  resolvedConcreteTrack = setting
  return setting
}

function clearMusicTimerOnly() {
  if (musicTimer) {
    clearInterval(musicTimer)
    musicTimer = null
  }
}

function fadeOutMusicBus() {
  if (!geoCtx || !musicGain) return
  try {
    const now = geoCtx.currentTime
    musicGain.gain.cancelScheduledValues(now)
    musicGain.gain.setTargetAtTime(0.0001, now, 0.025)
  } catch {}
}

function scheduleMusicLoop(
  concreteTrack: GeoConcreteMusicTrackId,
  options: { bypassMute: boolean; playImmediately?: boolean }
) {
  clearMusicTimerOnly()
  const comp = GEO_MUSIC_COMPOSITIONS[concreteTrack] || GEO_MUSIC_COMPOSITIONS.horizonte_classico
  const intervalMs = musicMode === 'urgent' ? comp.urgentStepMs : comp.stepMs
  currentIntervalMs = intervalMs

  const runTick = () => {
    if (typeof document !== 'undefined' && document.hidden) return
    if (!options.bypassMute && (isPlayMuted() || isGeoMusicMuted())) return
    const ctx = getCtx(options.bypassMute)
    if (!ctx) return
    const bus = getMusicBus(ctx, comp.filterCutoff)
    comp.playStep(ctx, bus, musicStep, musicMode)
    musicStep++
  }

  if (options.playImmediately) {
    runTick()
  }
  musicTimer = setInterval(runTick, intervalMs)
}

export function getActiveGeoMusicTrack(): GeoMusicTrackId {
  return activeTrackSetting
}

export function getResolvedGeoMusicTrack(): GeoConcreteMusicTrackId | null {
  return resolvedConcreteTrack
}

export function startGeoMusic(mode: GeoMusicMode = 'explore', trackOverride?: GeoMusicTrackId) {
  musicMode = mode
  if (trackOverride !== undefined) {
    activeTrackSetting = normalizeGeoMusicTrackId(trackOverride)
  }
  if (typeof window === 'undefined') return
  if (activeTrackSetting === 'silencio') {
    resolvedConcreteTrack = null
    stopGeoMusic()
    return
  }
  if (isPlayMuted() || isGeoMusicMuted()) return

  const prevConcrete = resolvedConcreteTrack
  const nextConcrete = resolveConcreteTrack(activeTrackSetting, false)
  if (!nextConcrete) {
    stopGeoMusic()
    return
  }

  if (musicTimer && !isPreviewMode && prevConcrete === nextConcrete) {
    setGeoMusicMode(mode)
    return
  }

  isPreviewMode = false
  musicStep = 0
  scheduleMusicLoop(nextConcrete, { bypassMute: false, playImmediately: false })
}

export function syncGeoMusicTrack(
  track: GeoMusicTrackId,
  options?: { autoStartIfAllowed?: boolean; defaultMode?: GeoMusicMode }
) {
  const normalized = normalizeGeoMusicTrackId(track)
  const prevSetting = activeTrackSetting
  const prevConcrete = resolvedConcreteTrack
  activeTrackSetting = normalized

  if (normalized === 'silencio') {
    resolvedConcreteTrack = null
    if (!isPreviewMode) stopGeoMusic()
    return
  }

  const nextConcrete = resolveConcreteTrack(
    normalized,
    normalized === 'aleatorio' && prevSetting !== 'aleatorio'
  )
  if (!nextConcrete) return

  if (isPreviewMode) return

  if (musicTimer) {
    if (prevConcrete !== nextConcrete) {
      musicStep = 0
      scheduleMusicLoop(nextConcrete, { bypassMute: false, playImmediately: false })
    }
    return
  }

  if (options?.autoStartIfAllowed && !isPlayMuted() && !isGeoMusicMuted()) {
    musicMode = options.defaultMode ?? musicMode
    musicStep = 0
    scheduleMusicLoop(nextConcrete, { bypassMute: false, playImmediately: false })
  }
}

export function setGeoMusicMode(mode: GeoMusicMode) {
  musicMode = mode
  if (!musicTimer || !resolvedConcreteTrack) return
  const comp = GEO_MUSIC_COMPOSITIONS[resolvedConcreteTrack] || GEO_MUSIC_COMPOSITIONS.horizonte_classico
  const nextIntervalMs = mode === 'urgent' ? comp.urgentStepMs : comp.stepMs
  if (nextIntervalMs !== currentIntervalMs) {
    scheduleMusicLoop(resolvedConcreteTrack, { bypassMute: isPreviewMode, playImmediately: false })
  }
}

export function stopGeoMusic() {
  clearMusicTimerOnly()
  fadeOutMusicBus()
  isPreviewMode = false
}

export function previewGeoMusicTrack(
  track: GeoConcreteMusicTrackId,
  mode: GeoMusicMode = 'explore'
) {
  if (typeof window === 'undefined') return
  const safeTrack = CONCRETE_GEO_MUSIC_TRACK_IDS.includes(track) ? track : 'horizonte_classico'
  clearMusicTimerOnly()
  isPreviewMode = true
  musicMode = mode
  musicStep = 0
  resolvedConcreteTrack = safeTrack
  scheduleMusicLoop(safeTrack, { bypassMute: true, playImmediately: true })
}

export function stopGeoMusicPreview() {
  if (isPreviewMode) {
    stopGeoMusic()
  }
}

export const geoSfx = {
  calculatingLock() {
    sweep(280, 660, 0.28, 'sine', 0.065, 0)
    tone(1046.5, 0.14, 'sine', 0.05, 0.18)
    tone(1318.5, 0.18, 'sine', 0.055, 0.38)
    void triggerHaptic('impactLight')
  },
  nextRoundWarp() {
    sweep(140, 740, 0.65, 'sine', 0.08, 0)
    sweep(210, 920, 0.55, 'triangle', 0.04, 0.08)
    tone(523.25, 0.24, 'triangle', 0.065, 0.42)
    tone(659.25, 0.28, 'triangle', 0.07, 0.52)
    tone(783.99, 0.36, 'sine', 0.08, 0.64)
    void triggerHaptic('impactMedium')
  },
  takeoff() {
    sweep(110, 480, 0.95, 'sine', 0.09, 0)
    sweep(165, 720, 0.85, 'triangle', 0.045, 0.12)
    tone(523.25, 0.35, 'triangle', 0.07, 0.55)
    tone(659.25, 0.45, 'sine', 0.08, 0.72)
    void triggerHaptic('impactMedium')
  },
  pinDrop() {
    sweep(680, 320, 0.1, 'triangle', 0.09, 0)
    tone(880, 0.08, 'sine', 0.05, 0.05)
    void triggerHaptic('selection')
  },
  radarPing() {
    tone(1046.5, 0.25, 'sine', 0.09, 0)
    tone(1046.5, 0.2, 'sine', 0.04, 0.28)
    tone(1318.5, 0.24, 'sine', 0.05, 0.52)
    void triggerHaptic('impactLight')
  },
  compassSpin() {
    sweep(380, 760, 0.18, 'triangle', 0.07, 0)
    sweep(760, 520, 0.18, 'triangle', 0.06, 0.18)
    tone(1174.66, 0.2, 'sine', 0.08, 0.34)
    void triggerHaptic('selection')
  },
  powerActivate() {
    tone(440, 0.08, 'triangle', 0.09, 0)
    tone(659.25, 0.1, 'triangle', 0.09, 0.06)
    tone(987.77, 0.18, 'sine', 0.1, 0.12)
    void triggerHaptic('impactMedium')
  },
  eventAlert() {
    tone(392, 0.1, 'triangle', 0.1, 0)
    tone(587.33, 0.12, 'triangle', 0.1, 0.09)
    tone(783.99, 0.22, 'sine', 0.11, 0.18)
    void triggerHaptic('impactMedium')
  },
  countdown(urgent = false) {
    tone(urgent ? 987.77 : 523.25, 0.07, urgent ? 'square' : 'triangle', urgent ? 0.055 : 0.045)
  },
  routeSweep() {
    sweep(260, 880, 0.52, 'sine', 0.06, 0)
  },
  revealGood() {
    tone(440, 0.12, 'triangle', 0.09, 0)
    tone(554.37, 0.14, 'triangle', 0.1, 0.09)
    tone(659.25, 0.24, 'sine', 0.11, 0.18)
    void triggerHaptic('success')
  },
  revealPerfect() {
    [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
      tone(f, 0.28, i >= 3 ? 'sine' : 'triangle', 0.11, i * 0.07)
    })
    void triggerHaptic('impactHeavy')
  },
  perfect5000Cinematic() {
    // 1. Impact sub-bass drop + orbital shimmer riser
    sweep(160, 48, 0.58, 'sine', 0.13, 0)
    sweep(320, 1320, 0.24, 'triangle', 0.048, 0)

    // 2. Heroic ascending fanfare (C major 9th)
    ;[523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => {
      tone(f, i >= 4 ? 0.46 : 0.34, i % 2 === 0 ? 'triangle' : 'sine', i >= 4 ? 0.11 : 0.095, 0.09 + i * 0.06)
    })

    // 3. Triumphant broadcast chord swell
    ;[261.63, 392.0, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(f, 0.85, i < 2 ? 'sine' : i % 2 === 0 ? 'triangle' : 'sine', i === 0 ? 0.065 : 0.045 + (i % 3) * 0.008, 0.52)
    })

    // 4. Crystalline firework sparkle chimes synced to canvas bursts
    ;[1567.98, 2093.0, 2637.02].forEach((f, i) => {
      tone(f, 0.28, 'sine', 0.055, 0.78 + i * 0.065)
      tone(f, 0.36, 'sine', 0.055, 1.22 + i * 0.055)
    })

    void triggerHaptic('impactHeavy')
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        void triggerHaptic('success')
      }, 300)
    }
  },
  momentFanfare() {
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      tone(f, 0.24, 'triangle', 0.095, i * 0.06)
    })
  },
  continentMastered() {
    [392, 523.25, 659.25, 783.99, 1046.5, 1567.98].forEach((f, i) => {
      tone(f, 0.32, i > 3 ? 'sine' : 'triangle', 0.11, i * 0.08)
    })
    void triggerHaptic('success')
  },
  podiumCelebration() {
    [392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) => {
      tone(f, 0.36, 'triangle', 0.1, i * 0.09)
    })
    void triggerHaptic('success')
  },
  medalUnlock(tier: 'bronze' | 'silver' | 'gold' | 'platinum') {
    const chords: Record<string, number[]> = {
      bronze: [329.63, 392.0, 493.88],
      silver: [392.0, 493.88, 587.33, 783.99],
      gold: [440.0, 554.37, 659.25, 880.0, 1108.73],
      platinum: [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98],
    }
    const notes = chords[tier] || chords.bronze
    notes.forEach((f, i) => {
      tone(f, tier === 'platinum' ? 0.42 : 0.3, i >= notes.length - 2 ? 'sine' : 'triangle', 0.11, i * 0.07)
    })
    void triggerHaptic(tier === 'platinum' || tier === 'gold' ? 'impactHeavy' : 'success')
  },
  eliminationAlert() {
    sweep(320, 110, 0.42, 'sawtooth', 0.055, 0)
    tone(146.83, 0.35, 'triangle', 0.08, 0.16)
    void triggerHaptic('impactHeavy')
  },
  eliminationCinematic() {
    // Soft low A-minor pad (melancholic sigh)
    tone(110.0, 1.35, 'sine', 0.055, 0)
    tone(164.81, 1.25, 'sine', 0.04, 0.06)
    // Slow descending minor melody (C4 -> B3 -> A3 -> E3)
    const notes: Array<[number, number, number]> = [
      [261.63, 0.34, 0.08],
      [246.94, 0.34, 0.36],
      [220.0, 0.42, 0.64],
      [164.81, 0.72, 0.96],
    ]
    notes.forEach(([freq, dur, delay]) => {
      tone(freq, dur, 'sine', 0.065, delay)
      tone(freq, dur * 0.85, 'triangle', 0.025, delay)
    })
    void triggerHaptic('impactMedium')
  },
  survivalVictoryCinematic() {
    // 1. Sub-bass victory drop + ascending orbital shimmer
    sweep(180, 52, 0.55, 'sine', 0.14, 0)
    sweep(280, 1568, 0.28, 'triangle', 0.05, 0)

    // 2. Heroic brass-like ascending Victory Royale fanfare
    ;[392.0, 523.25, 659.25, 783.99, 880.0, 1046.5, 1318.51].forEach((f, i) => {
      const delay = 0.08 + i * 0.062
      const dur = i >= 5 ? 0.52 : 0.32
      tone(f, dur, 'triangle', i >= 5 ? 0.115 : 0.095, delay)
      tone(f, dur * 0.9, 'sine', i >= 5 ? 0.075 : 0.055, delay + 0.015)
    })

    // 3. Warm triumphant Cmaj9 stadium chord swell
    ;[261.63, 392.0, 523.25, 659.25, 783.99, 1174.66].forEach((f, i) => {
      tone(f, 0.96, i < 2 ? 'sine' : 'triangle', i === 0 ? 0.07 : 0.048 + (i % 3) * 0.008, 0.56)
    })

    // 4. Synchronized crystalline firework sparkle chimes
    ;[0.66, 1.12, 1.66].forEach((waveDelay, waveIdx) => {
      const sparkleNotes =
        waveIdx === 0
          ? [1567.98, 2093.0, 2637.02]
          : waveIdx === 1
            ? [1318.51, 1760.0, 2349.32]
            : [1567.98, 1975.53, 2637.02, 3135.96]
      sparkleNotes.forEach((f, i) => {
        tone(f, 0.3, 'sine', 0.05, waveDelay + i * 0.055)
      })
    })

    void triggerHaptic('impactHeavy')
    if (typeof window !== 'undefined') {
      window.setTimeout(() => {
        void triggerHaptic('success')
      }, 300)
      window.setTimeout(() => {
        void triggerHaptic('impactMedium')
      }, 680)
    }
  },
  victoryEncoreBurst() {
    sweep(240, 80, 0.18, 'sine', 0.1, 0)
    ;[1046.5, 1318.51, 1567.98, 2093.0].forEach((f, i) => {
      tone(f, 0.28, i >= 2 ? 'sine' : 'triangle', 0.075, 0.04 + i * 0.048)
    })
    void triggerHaptic('impactMedium')
  },
  survivedChime() {
    tone(523.25, 0.14, 'triangle', 0.08, 0)
    tone(659.25, 0.22, 'sine', 0.09, 0.09)
    void triggerHaptic('success')
  },
  raceGo() {
    tone(440, 0.09, 'triangle', 0.08, 0)
    tone(587.33, 0.09, 'triangle', 0.08, 0.1)
    tone(880, 0.28, 'sine', 0.11, 0.2)
    void triggerHaptic('impactMedium')
  },
  raceCountdownTick(isGo = false) {
    if (isGo) {
      sweep(523.25, 1046.5, 0.28, 'triangle', 0.09, 0)
      tone(523.25, 0.34, 'triangle', 0.09, 0)
      tone(659.25, 0.36, 'triangle', 0.09, 0.05)
      tone(783.99, 0.4, 'sine', 0.1, 0.1)
      tone(1046.5, 0.48, 'sine', 0.11, 0.16)
      void triggerHaptic('impactHeavy')
    } else {
      tone(660, 0.11, 'triangle', 0.075, 0)
      tone(880, 0.08, 'sine', 0.04, 0.02)
      void triggerHaptic('impactLight')
    }
  },
  finaleIntro() {
    sweep(130.81, 392.0, 0.85, 'sine', 0.075, 0)
    sweep(196.0, 523.25, 0.9, 'triangle', 0.045, 0.12)
    tone(523.25, 0.3, 'sine', 0.055, 0.48)
    tone(659.25, 0.32, 'sine', 0.06, 0.62)
    tone(783.99, 0.38, 'triangle', 0.07, 0.76)
    void triggerHaptic('impactMedium')
  },
  podiumStep(rank: 1 | 2 | 3) {
    if (rank === 3) {
      tone(392.0, 0.2, 'triangle', 0.08, 0)
      tone(493.88, 0.24, 'sine', 0.075, 0.08)
      void triggerHaptic('impactLight')
    } else if (rank === 2) {
      tone(440.0, 0.22, 'triangle', 0.085, 0)
      tone(554.37, 0.26, 'sine', 0.085, 0.08)
      tone(659.25, 0.28, 'sine', 0.07, 0.16)
      void triggerHaptic('impactMedium')
    } else {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        tone(f, 0.38, i >= 2 ? 'sine' : 'triangle', 0.105, i * 0.065)
      })
      void triggerHaptic('impactHeavy')
    }
  },
  finaleVictoryFanfare(isWinner: boolean) {
    const notes = isWinner
      ? [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
      : [329.63, 392.0, 493.88, 587.33, 783.99, 987.77]
    notes.forEach((f, i) => {
      tone(f, isWinner ? 0.44 : 0.32, i >= notes.length - 2 ? 'sine' : 'triangle', isWinner ? 0.1 : 0.085, i * 0.075)
    })
    void triggerHaptic(isWinner ? 'impactHeavy' : 'success')
  },
  lobbyJoin() {
    tone(587.33, 0.08, 'sine', 0.06, 0)
    tone(783.99, 0.12, 'sine', 0.065, 0.06)
    void triggerHaptic('selection')
  },
  shieldUp() {
    sweep(220, 520, 0.22, 'triangle', 0.08, 0)
    tone(329.63, 0.26, 'sine', 0.075, 0.08)
    tone(493.88, 0.3, 'triangle', 0.08, 0.16)
    tone(659.25, 0.42, 'sine', 0.085, 0.26)
    void triggerHaptic('impactMedium')
  },
  timeBoost() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone(f, 0.14, 'sine', 0.08, i * 0.055)
    })
    sweep(650, 1280, 0.32, 'triangle', 0.055, 0.18)
    void triggerHaptic('success')
  },
  laserSlash() {
    sweep(1680, 260, 0.18, 'sawtooth', 0.055, 0)
    sweep(1320, 190, 0.16, 'triangle', 0.05, 0.14)
    sweep(1920, 320, 0.2, 'sawtooth', 0.05, 0.28)
    void triggerHaptic('impactMedium')
  },
  satelliteLock() {
    tone(1174.66, 0.12, 'sine', 0.06, 0)
    tone(1567.98, 0.12, 'sine', 0.06, 0.12)
    sweep(440, 980, 0.24, 'triangle', 0.055, 0.22)
    tone(1318.51, 0.3, 'sine', 0.075, 0.4)
    void triggerHaptic('impactLight')
  },
  doublePin() {
    sweep(740, 360, 0.11, 'triangle', 0.08, 0)
    tone(987.77, 0.1, 'sine', 0.06, 0.05)
    sweep(880, 440, 0.11, 'triangle', 0.08, 0.14)
    tone(1318.51, 0.18, 'sine', 0.07, 0.19)
    void triggerHaptic('impactMedium')
  },
  gpsLegendary() {
    [440, 554.37, 659.25, 880, 1108.73, 1318.51].forEach((f, i) => {
      tone(f, 0.34, i >= 4 ? 'sine' : 'triangle', 0.095, i * 0.055)
    })
    sweep(320, 1480, 0.45, 'sine', 0.05, 0.05)
    void triggerHaptic('impactHeavy')
  },
  intelDecode() {
    tone(880, 0.06, 'triangle', 0.045, 0)
    tone(1046.5, 0.06, 'triangle', 0.045, 0.065)
    tone(1318.51, 0.07, 'sine', 0.05, 0.13)
    tone(1567.98, 0.16, 'sine', 0.065, 0.2)
    void triggerHaptic('selection')
  },
  secondChanceWarmth(temp: 'burning' | 'warm' | 'mild' | 'cold') {
    if (temp === 'burning') {
      [587.33, 739.99, 880, 1174.66].forEach((f, i) => tone(f, 0.22, 'triangle', 0.09, i * 0.06))
      void triggerHaptic('impactHeavy')
    } else if (temp === 'warm') {
      tone(493.88, 0.16, 'triangle', 0.08, 0)
      tone(659.25, 0.24, 'sine', 0.085, 0.1)
      void triggerHaptic('impactMedium')
    } else if (temp === 'mild') {
      tone(392, 0.16, 'triangle', 0.075, 0)
      tone(440, 0.22, 'sine', 0.075, 0.12)
      void triggerHaptic('impactLight')
    } else {
      sweep(360, 190, 0.34, 'sine', 0.07, 0)
      tone(220, 0.28, 'triangle', 0.065, 0.16)
      void triggerHaptic('selection')
    }
  },
  dnaScan() {
    ;[392, 493.88, 587.33, 783.99, 987.77, 1174.66].forEach((f, i) => {
      tone(f, 0.14, i % 2 === 0 ? 'sine' : 'triangle', 0.055, i * 0.055)
      tone(f * 1.25, 0.1, 'sine', 0.03, i * 0.055 + 0.025)
    })
    sweep(440, 1320, 0.36, 'sine', 0.035, 0.05)
    void triggerHaptic('impactLight')
  },
  ghostSonar() {
    tone(523.25, 0.55, 'sine', 0.075, 0)
    tone(261.63, 0.72, 'sine', 0.055, 0.04)
    sweep(620, 290, 0.52, 'sine', 0.04, 0.18)
    tone(523.25, 0.42, 'sine', 0.035, 0.46)
    void triggerHaptic('impactMedium')
  },
  trafficChime() {
    tone(740, 0.09, 'triangle', 0.07, 0)
    tone(987.77, 0.12, 'triangle', 0.075, 0.1)
    tone(1174.66, 0.18, 'sine', 0.065, 0.2)
    void triggerHaptic('selection')
  },
  colorRestore() {
    ;[261.63, 329.63, 392.0, 493.88, 587.33, 783.99, 1046.5].forEach((f, i) => {
      tone(f, 0.65, i < 3 ? 'triangle' : 'sine', i < 3 ? 0.055 : 0.065, i * 0.055)
    })
    sweep(330, 1318.5, 0.55, 'sine', 0.04, 0.04)
    void triggerHaptic('success')
  },
  fireRoar() {
    sweep(150, 52, 0.75, 'sawtooth', 0.045, 0)
    sweep(240, 78, 0.62, 'triangle', 0.065, 0.04)
    sweep(110, 42, 0.85, 'sine', 0.085, 0)
    tone(196, 0.35, 'sawtooth', 0.02, 0.12)
    void triggerHaptic('impactHeavy')
  },
  signalTransmit() {
    tone(1174.66, 0.07, 'sine', 0.065, 0)
    tone(1567.98, 0.07, 'sine', 0.065, 0.09)
    tone(1760.0, 0.16, 'triangle', 0.075, 0.18)
    tone(1174.66, 0.06, 'sine', 0.03, 0.36)
    void triggerHaptic('impactLight')
  },
  bossIntro() {
    // Sub-bass boss entrance drop
    sweep(130, 36, 0.95, 'sine', 0.12, 0)
    sweep(195, 58, 0.85, 'sawtooth', 0.032, 0.05)
    // Dramatic brass-like minor->heroic chord
    ;[146.83, 220.0, 293.66, 349.23, 440.0].forEach((f, i) => {
      tone(f, 0.85, 'triangle', 0.065, 0.18 + i * 0.06)
      tone(f, 0.7, 'sawtooth', 0.018, 0.22 + i * 0.06)
    })
    tone(587.33, 0.65, 'sine', 0.08, 0.56)
    void triggerHaptic('impactHeavy')
  },
  solarChime() {
    // Warm golden rising major-9th harp shimmer
    ;[293.66, 369.99, 440.0, 554.37, 659.25, 880.0, 1108.73].forEach((f, i) => {
      tone(f, 0.42, i < 3 ? 'triangle' : 'sine', i < 3 ? 0.055 : 0.068, i * 0.055)
    })
    sweep(440, 1318.5, 0.48, 'sine', 0.036, 0.06)
    void triggerHaptic('impactLight')
  },
}
