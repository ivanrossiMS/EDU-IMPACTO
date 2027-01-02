'use client'

import { isPlayMuted } from '@/lib/impacto-play/soundEffects'
import {
  CONCRETE_SNAKE_MUSIC_TRACK_IDS,
  DEFAULT_SNAKE_MUSIC_TRACK_ID,
  normalizeSnakeMusicTrackId,
  type SnakeArenaWeatherId,
  type SnakeConcreteMusicTrackId,
  type SnakeMusicTrackId,
} from './types'

export type SnakeMusicIntensity = 'chill' | 'normal' | 'hype' | 'boss' | 'final_rush'

export const MUSIC_MUTE_KEY = 'impacto_snake_music_muted'

const LOOKAHEAD_MS = 25
const SCHEDULE_AHEAD_SEC = 0.12
const TOTAL_STEPS = 256 // 16 bars × 16 sixteenth notes

export function resolveSnakeMusicIntensity(input: {
  introCountdownActive: boolean
  matchFinished: boolean
  isTimedMode: boolean
  timeLeftSec: number
  stormPct: number
  goldenPinataActive: boolean
  hasActivePower: boolean
  killStreak: number
  weatherId?: SnakeArenaWeatherId | null
  hasSpecialEvent?: boolean
}): SnakeMusicIntensity | 'off' {
  if (input.matchFinished) return 'off'
  if (input.introCountdownActive) return 'chill'
  if (
    (input.isTimedMode && input.timeLeftSec > 0 && input.timeLeftSec <= 30) ||
    (!input.isTimedMode && input.stormPct <= 35)
  ) {
    return 'final_rush'
  }
  if (input.goldenPinataActive) return 'boss'
  if (
    input.hasActivePower ||
    input.killStreak >= 3 ||
    input.weatherId === 'super_turbo' ||
    input.weatherId === 'gem_fever' ||
    Boolean(input.hasSpecialEvent)
  ) {
    return 'hype'
  }
  return 'normal'
}

function midi(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12)
}

interface MusicBusNodes {
  dry: GainNode
  delaySend: GainNode
  delayNode: DelayNode
  delayTone: BiquadFilterNode
  delayFeedback: GainNode
  masterFilter: BiquadFilterNode
  masterGain: GainNode
  compressor: DynamicsCompressorNode
}

interface SnakeMusicComposition {
  bpm: number
  swing: number
  filterCutoff: number
  playStep: (
    ctx: AudioContext,
    bus: MusicBusNodes,
    step: number,
    time: number,
    stepDur: number,
    intensity: SnakeMusicIntensity
  ) => void
}

const INTENSITY_PARAMS: Record<
  SnakeMusicIntensity,
  { tempoMult: number; cutoffMult: number; fixedCutoff?: number; volScale: number }
> = {
  chill: { tempoMult: 0.96, cutoffMult: 1, fixedCutoff: 1350, volScale: 0.78 },
  normal: { tempoMult: 1.0, cutoffMult: 1.0, volScale: 1.0 },
  hype: { tempoMult: 1.04, cutoffMult: 1.4, volScale: 1.06 },
  boss: { tempoMult: 1.05, cutoffMult: 1.32, volScale: 1.08 },
  final_rush: { tempoMult: 1.08, cutoffMult: 1.55, volScale: 1.1 },
}

const BASE_MASTER_GAIN = 0.72
const DUCKED_GAIN_MULT = 0.34

// Module-level audio state
let musicCtx: AudioContext | null = null
let busNodes: MusicBusNodes | null = null
let hatNoiseBuffer: AudioBuffer | null = null
let snareNoiseBuffer: AudioBuffer | null = null
let schedulerTimer: ReturnType<typeof setInterval> | null = null
let visibilityListenerBound = false
let hiddenWhilePlaying = false
let duckTimer: ReturnType<typeof setTimeout> | null = null

let isPlaying = false
let isPreviewMode = false
let isDucked = false
let currentStep = 0
let nextNoteTime = 0
let currentIntensity: SnakeMusicIntensity = 'normal'
let activeTrackSetting: SnakeMusicTrackId = DEFAULT_SNAKE_MUSIC_TRACK_ID
let resolvedConcreteTrack: SnakeConcreteMusicTrackId | null = null
let lastRandomPick: SnakeConcreteMusicTrackId | null = null
let activeMusicEnabled = true

function safeFreq(f: number): number {
  return Math.max(30, Math.min(18000, f))
}

function safeGain(g: number): number {
  return Math.max(0.0001, g)
}

function getTargetMasterGain(): number {
  const p = INTENSITY_PARAMS[currentIntensity] || INTENSITY_PARAMS.normal
  const base = BASE_MASTER_GAIN * p.volScale
  return isDucked ? base * DUCKED_GAIN_MULT : base
}

function getTargetCutoff(comp: SnakeMusicComposition): number {
  const p = INTENSITY_PARAMS[currentIntensity] || INTENSITY_PARAMS.normal
  if (p.fixedCutoff) return p.fixedCutoff
  if (currentIntensity === 'hype') return Math.min(7200, comp.filterCutoff * p.cutoffMult)
  if (currentIntensity === 'boss') return Math.min(6800, comp.filterCutoff * p.cutoffMult)
  if (currentIntensity === 'final_rush') return Math.min(7800, comp.filterCutoff * p.cutoffMult)
  return comp.filterCutoff
}

function ensureVisibilityListener() {
  if (visibilityListenerBound || typeof document === 'undefined') return
  visibilityListenerBound = true
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (isPlaying) hiddenWhilePlaying = true
      return
    }
    if (hiddenWhilePlaying && musicCtx && isPlaying) {
      hiddenWhilePlaying = false
      nextNoteTime = musicCtx.currentTime + 0.05
    }
  })
}

function getAudioContext(bypassMute = false): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (!bypassMute && isPlayMuted()) return null
  try {
    if (!musicCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (Ctx) {
        musicCtx = new Ctx()
        busNodes = null
      }
    }
    if (musicCtx && musicCtx.state === 'suspended') {
      void musicCtx.resume().catch(() => {})
    }
    return musicCtx
  } catch {
    return null
  }
}

function getNoiseBuffer(ctx: AudioContext, durationSec: number, kind: 'hat' | 'snare'): AudioBuffer {
  const cached = kind === 'hat' ? hatNoiseBuffer : snareNoiseBuffer
  if (cached && cached.sampleRate === ctx.sampleRate) return cached
  const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1
  }
  if (kind === 'hat') hatNoiseBuffer = buf
  else snareNoiseBuffer = buf
  return buf
}

function getMusicBus(ctx: AudioContext): MusicBusNodes {
  if (!busNodes) {
    const dry = ctx.createGain()
    dry.gain.setValueAtTime(1.0, ctx.currentTime)

    const masterFilter = ctx.createBiquadFilter()
    masterFilter.type = 'lowpass'
    masterFilter.frequency.setValueAtTime(3400, ctx.currentTime)
    masterFilter.Q.setValueAtTime(0.85, ctx.currentTime)

    const masterGain = ctx.createGain()
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime)

    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.setValueAtTime(-18, ctx.currentTime)
    compressor.knee.setValueAtTime(18, ctx.currentTime)
    compressor.ratio.setValueAtTime(3, ctx.currentTime)
    compressor.attack.setValueAtTime(0.008, ctx.currentTime)
    compressor.release.setValueAtTime(0.16, ctx.currentTime)

    const delaySend = ctx.createGain()
    delaySend.gain.setValueAtTime(0.22, ctx.currentTime)

    const delayNode = ctx.createDelay(1.0)
    delayNode.delayTime.setValueAtTime(0.36, ctx.currentTime)

    const delayTone = ctx.createBiquadFilter()
    delayTone.type = 'lowpass'
    delayTone.frequency.setValueAtTime(2200, ctx.currentTime)

    const delayFeedback = ctx.createGain()
    delayFeedback.gain.setValueAtTime(0.26, ctx.currentTime)

    // Dry path -> masterFilter -> masterGain -> compressor -> destination
    dry.connect(masterFilter)
    masterFilter.connect(masterGain)
    masterGain.connect(compressor)
    compressor.connect(ctx.destination)

    // Tempo-synced delay send -> delayNode -> delayTone -> masterFilter (+ feedback)
    delaySend.connect(delayNode)
    delayNode.connect(delayTone)
    delayTone.connect(delayFeedback)
    delayFeedback.connect(delayNode)
    delayTone.connect(masterFilter)

    busNodes = {
      dry,
      delaySend,
      delayNode,
      delayTone,
      delayFeedback,
      masterFilter,
      masterGain,
      compressor,
    }
  }
  return busNodes
}

function applyBusParameters(ctx: AudioContext, comp: SnakeMusicComposition, rampGain = true) {
  const bus = getMusicBus(ctx)
  const now = ctx.currentTime
  const p = INTENSITY_PARAMS[currentIntensity] || INTENSITY_PARAMS.normal
  const sixteenthSec = 60 / (comp.bpm * p.tempoMult) / 4
  const dottedEighth = Math.max(0.08, Math.min(0.6, 3 * sixteenthSec))
  try {
    bus.delayNode.delayTime.setTargetAtTime(dottedEighth, now, 0.08)
    bus.masterFilter.frequency.setTargetAtTime(getTargetCutoff(comp), now, 0.14)
    if (rampGain) {
      bus.masterGain.gain.cancelScheduledValues(now)
      bus.masterGain.gain.setTargetAtTime(getTargetMasterGain(), now, 0.08)
    }
  } catch {}
}

// ============================================================
// Expressive Synth Instrument Primitives (Sample-Accurate)
// ============================================================

function playKick(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  vol = 0.072,
  punch = 1.0
) {
  try {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(safeFreq(148 * punch), time)
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.095)
    g.gain.setValueAtTime(0.0001, time)
    g.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.16)
    osc.connect(g)
    g.connect(bus.dry)
    osc.start(time)
    osc.stop(time + 0.18)

    // Short punch click transient for clarity on laptop/phone speakers
    const click = ctx.createOscillator()
    const cg = ctx.createGain()
    click.type = 'triangle'
    click.frequency.setValueAtTime(290 * punch, time)
    click.frequency.exponentialRampToValueAtTime(92, time + 0.025)
    cg.gain.setValueAtTime(0.0001, time)
    cg.gain.exponentialRampToValueAtTime(safeGain(vol * 0.35), time + 0.002)
    cg.gain.exponentialRampToValueAtTime(0.0001, time + 0.032)
    click.connect(cg)
    cg.connect(bus.dry)
    click.start(time)
    click.stop(time + 0.04)
  } catch {}
}

function playSnare(ctx: AudioContext, bus: MusicBusNodes, time: number, vol = 0.045) {
  try {
    const src = ctx.createBufferSource()
    src.buffer = getNoiseBuffer(ctx, 0.22, 'snare')
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(1900, time)
    bp.Q.setValueAtTime(0.9, time)
    const ng = ctx.createGain()
    ng.gain.setValueAtTime(0.0001, time)
    ng.gain.exponentialRampToValueAtTime(safeGain(vol * 0.85), time + 0.003)
    ng.gain.exponentialRampToValueAtTime(0.0001, time + 0.125)
    src.connect(bp)
    bp.connect(ng)
    ng.connect(bus.dry)
    src.start(time)
    src.stop(time + 0.15)

    // Body tone
    const body = ctx.createOscillator()
    const bg = ctx.createGain()
    body.type = 'triangle'
    body.frequency.setValueAtTime(195, time)
    body.frequency.exponentialRampToValueAtTime(115, time + 0.075)
    bg.gain.setValueAtTime(0.0001, time)
    bg.gain.exponentialRampToValueAtTime(safeGain(vol * 0.65), time + 0.003)
    bg.gain.exponentialRampToValueAtTime(0.0001, time + 0.09)
    body.connect(bg)
    bg.connect(bus.dry)
    body.start(time)
    body.stop(time + 0.11)
  } catch {}
}

function playClap(ctx: AudioContext, bus: MusicBusNodes, time: number, vol = 0.036) {
  try {
    const buf = getNoiseBuffer(ctx, 0.22, 'snare')
    const offsets = [0, 0.011]
    for (let i = 0; i < offsets.length; i++) {
      const t0 = time + offsets[i]
      const src = ctx.createBufferSource()
      src.buffer = buf
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.setValueAtTime(1450, t0)
      bp.Q.setValueAtTime(1.1, t0)
      const g = ctx.createGain()
      const dur = i === 1 ? 0.095 : 0.028
      g.gain.setValueAtTime(0.0001, t0)
      g.gain.exponentialRampToValueAtTime(safeGain(i === 1 ? vol : vol * 0.72), t0 + 0.002)
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
      src.connect(bp)
      bp.connect(g)
      g.connect(bus.dry)
      src.start(t0)
      src.stop(t0 + dur + 0.02)
    }
  } catch {}
}

function playHat(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  vol = 0.02,
  open = false
) {
  try {
    const dur = open ? 0.12 : 0.036
    const src = ctx.createBufferSource()
    src.buffer = getNoiseBuffer(ctx, 0.12, 'hat')
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.setValueAtTime(7800, time)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, time)
    g.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.002)
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur)
    src.connect(hp)
    hp.connect(g)
    g.connect(bus.dry)
    src.start(time)
    src.stop(time + dur + 0.02)
  } catch {}
}

function playShaker(ctx: AudioContext, bus: MusicBusNodes, time: number, vol = 0.015) {
  try {
    const dur = 0.045
    const src = ctx.createBufferSource()
    src.buffer = getNoiseBuffer(ctx, 0.12, 'hat')
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(6400, time)
    bp.Q.setValueAtTime(2.0, time)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, time)
    g.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.007)
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur)
    src.connect(bp)
    bp.connect(g)
    g.connect(bus.dry)
    src.start(time)
    src.stop(time + dur + 0.02)
  } catch {}
}

function playTomFill(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  startHz: number,
  vol = 0.05
) {
  try {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(safeFreq(startHz), time)
    osc.frequency.exponentialRampToValueAtTime(safeFreq(startHz * 0.54), time + 0.11)
    g.gain.setValueAtTime(0.0001, time)
    g.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14)
    osc.connect(g)
    g.connect(bus.dry)
    osc.start(time)
    osc.stop(time + 0.16)
  } catch {}
}

function playFunkBass(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  freq: number,
  dur: number,
  vol = 0.058,
  bright = 1.0
) {
  try {
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.Q.setValueAtTime(3.2, time)
    lp.frequency.setValueAtTime(safeFreq(freq * 5.2 * bright), time)
    lp.frequency.exponentialRampToValueAtTime(safeFreq(freq * 1.55), time + 0.11)

    const saw = ctx.createOscillator()
    saw.type = 'sawtooth'
    saw.frequency.setValueAtTime(safeFreq(freq), time)

    const sub = ctx.createOscillator()
    sub.type = 'sine'
    sub.frequency.setValueAtTime(safeFreq(freq), time)

    const sawGain = ctx.createGain()
    sawGain.gain.setValueAtTime(0.55, time)
    const subGain = ctx.createGain()
    subGain.gain.setValueAtTime(0.75, time)

    const env = ctx.createGain()
    const safeDur = Math.max(0.05, dur)
    env.gain.setValueAtTime(0.0001, time)
    env.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, time + safeDur)

    saw.connect(sawGain)
    sawGain.connect(lp)
    sub.connect(subGain)
    subGain.connect(lp)
    lp.connect(env)
    env.connect(bus.dry)

    saw.start(time)
    sub.start(time)
    saw.stop(time + safeDur + 0.03)
    sub.stop(time + safeDur + 0.03)
  } catch {}
}

function playWarmPad(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  freqs: number[],
  dur: number,
  vol = 0.018,
  cutoff = 1550
) {
  try {
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(safeFreq(cutoff), time)
    lp.Q.setValueAtTime(0.7, time)

    const env = ctx.createGain()
    const safeDur = Math.max(0.18, dur)
    env.gain.setValueAtTime(0.0001, time)
    env.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.055)
    env.gain.exponentialRampToValueAtTime(0.0001, time + safeDur)

    lp.connect(env)
    env.connect(bus.dry)

    const perVoice = freqs.length > 0 ? 1 / Math.sqrt(freqs.length) : 1
    freqs.forEach((f, idx) => {
      const o1 = ctx.createOscillator()
      const o2 = ctx.createOscillator()
      const vg = ctx.createGain()
      vg.gain.setValueAtTime(perVoice * 0.55, time)
      o1.type = 'triangle'
      o2.type = 'triangle'
      o1.frequency.setValueAtTime(safeFreq(f), time)
      o2.frequency.setValueAtTime(safeFreq(f), time)
      o1.detune.setValueAtTime(idx % 2 === 0 ? -5 : 5, time)
      o2.detune.setValueAtTime(idx % 2 === 0 ? 5 : -5, time)
      o1.connect(vg)
      o2.connect(vg)
      vg.connect(lp)
      o1.start(time)
      o2.start(time)
      o1.stop(time + safeDur + 0.04)
      o2.stop(time + safeDur + 0.04)
    })
  } catch {}
}

function playMarimbaPluck(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  freq: number,
  dur: number,
  vol = 0.044,
  sendDelay = false
) {
  try {
    const safeDur = Math.max(0.06, dur)
    const fund = ctx.createOscillator()
    const fg = ctx.createGain()
    fund.type = 'sine'
    fund.frequency.setValueAtTime(safeFreq(freq), time)
    fg.gain.setValueAtTime(0.0001, time)
    fg.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.005)
    fg.gain.exponentialRampToValueAtTime(0.0001, time + safeDur)
    fund.connect(fg)
    fg.connect(bus.dry)
    if (sendDelay) fg.connect(bus.delaySend)
    fund.start(time)
    fund.stop(time + safeDur + 0.03)

    // Woody harmonic overtone clicks (2x and 3x)
    const h2 = ctx.createOscillator()
    const h2g = ctx.createGain()
    h2.type = 'triangle'
    h2.frequency.setValueAtTime(safeFreq(freq * 2), time)
    h2g.gain.setValueAtTime(0.0001, time)
    h2g.gain.exponentialRampToValueAtTime(safeGain(vol * 0.28), time + 0.003)
    h2g.gain.exponentialRampToValueAtTime(0.0001, time + 0.045)
    h2.connect(h2g)
    h2g.connect(bus.dry)
    h2.start(time)
    h2.stop(time + 0.06)

    const h3 = ctx.createOscillator()
    const h3g = ctx.createGain()
    h3.type = 'sine'
    h3.frequency.setValueAtTime(safeFreq(freq * 3), time)
    h3g.gain.setValueAtTime(0.0001, time)
    h3g.gain.exponentialRampToValueAtTime(safeGain(vol * 0.16), time + 0.002)
    h3g.gain.exponentialRampToValueAtTime(0.0001, time + 0.038)
    h3.connect(h3g)
    h3g.connect(bus.dry)
    h3.start(time)
    h3.stop(time + 0.05)
  } catch {}
}

function playArcadeLead(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  freq: number,
  dur: number,
  vol = 0.032,
  wave: OscillatorType = 'sawtooth',
  detune = 6
) {
  try {
    const safeDur = Math.max(0.05, dur)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(safeFreq(Math.min(5800, freq * 5.5)), time)
    lp.frequency.exponentialRampToValueAtTime(safeFreq(Math.max(900, freq * 2.2)), time + safeDur * 0.7)
    lp.Q.setValueAtTime(1.1, time)

    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, time)
    env.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.007)
    env.gain.exponentialRampToValueAtTime(0.0001, time + safeDur)

    const o1 = ctx.createOscillator()
    o1.type = wave
    o1.frequency.setValueAtTime(safeFreq(freq), time)
    o1.detune.setValueAtTime(-detune, time)

    const o2 = ctx.createOscillator()
    o2.type = 'triangle'
    o2.frequency.setValueAtTime(safeFreq(freq), time)
    o2.detune.setValueAtTime(detune, time)

    const g1 = ctx.createGain()
    g1.gain.setValueAtTime(0.45, time)
    const g2 = ctx.createGain()
    g2.gain.setValueAtTime(0.7, time)

    o1.connect(g1)
    o2.connect(g2)
    g1.connect(lp)
    g2.connect(lp)
    lp.connect(env)
    env.connect(bus.dry)
    env.connect(bus.delaySend)

    o1.start(time)
    o2.start(time)
    o1.stop(time + safeDur + 0.03)
    o2.stop(time + safeDur + 0.03)
  } catch {}
}

function playStabChord(
  ctx: AudioContext,
  bus: MusicBusNodes,
  time: number,
  freqs: number[],
  dur: number,
  vol = 0.022
) {
  try {
    const safeDur = Math.max(0.06, dur)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(3800, time)
    lp.frequency.exponentialRampToValueAtTime(980, time + Math.min(0.14, safeDur))
    lp.Q.setValueAtTime(1.4, time)

    const env = ctx.createGain()
    env.gain.setValueAtTime(0.0001, time)
    env.gain.exponentialRampToValueAtTime(safeGain(vol), time + 0.005)
    env.gain.exponentialRampToValueAtTime(0.0001, time + safeDur)

    lp.connect(env)
    env.connect(bus.dry)
    env.connect(bus.delaySend)

    const perVoice = freqs.length > 0 ? 1 / Math.sqrt(freqs.length) : 1
    freqs.forEach((f, idx) => {
      const o = ctx.createOscillator()
      o.type = idx % 2 === 0 ? 'sawtooth' : 'triangle'
      o.frequency.setValueAtTime(safeFreq(f), time)
      o.detune.setValueAtTime(idx % 2 === 0 ? -4 : 4, time)
      const vg = ctx.createGain()
      vg.gain.setValueAtTime(perVoice * 0.45, time)
      o.connect(vg)
      vg.connect(lp)
      o.start(time)
      o.stop(time + safeDur + 0.03)
    })
  } catch {}
}

// ============================================================
// Helper: section-aware intensity flags
// ============================================================

function isHighEnergy(intensity: SnakeMusicIntensity): boolean {
  return intensity === 'hype' || intensity === 'boss' || intensity === 'final_rush'
}

// ============================================================
// 6 Original 16-Bar (256 Step) Evolving Compositions
// ============================================================

// 1. NEON BOUNCE — Arcade Funk (124 BPM, F maj / D min, swung)
const NB_SECTIONS = {
  // Section A & A': Dm9 - G13 - Bbmaj7 - C9
  A: {
    bass: [38, 43, 46, 48],
    chords: [
      [53, 57, 60, 64], // F A C E (over D)
      [53, 59, 62, 64], // F B D E (over G)
      [53, 57, 62, 65], // F A D F (over Bb)
      [55, 58, 62, 64], // G Bb D E (over C)
    ],
  },
  // Section B (Chorus Lift): Bbmaj7 - C9 - Am7 - Dm9
  B: {
    bass: [46, 48, 45, 38],
    chords: [
      [58, 62, 65, 69],
      [55, 58, 62, 64],
      [55, 60, 64, 67],
      [53, 57, 60, 64],
    ],
  },
  // Section C (Playful Bridge): Gm7 - Am7 - Bbmaj7 - C9
  C: {
    bass: [43, 45, 46, 48],
    chords: [
      [53, 58, 62, 65],
      [55, 60, 64, 67],
      [58, 62, 65, 69],
      [55, 58, 62, 67],
    ],
  },
}

const NB_MELODY_A: Array<number | null> = [
  74, null, 72, 69, null, 72, 74, null, 77, null, 74, 72, null, 69, 67, null,
  71, null, 74, null, 76, null, 74, 71, 69, null, 67, null, 71, null, 74, null,
  74, null, 77, 79, null, 77, 74, null, 72, null, 74, null, 69, 72, null, null,
  76, null, 74, 72, null, 70, 72, null, 74, null, 76, null, 79, null, 76, null,
]

const NB_MELODY_B: Array<number | null> = [
  81, null, 79, 77, null, 74, 77, null, 81, null, 82, 81, null, 77, 74, null,
  79, null, 76, 72, null, 76, 79, null, 82, null, 79, 76, null, 74, 72, null,
  79, null, 76, 72, null, 74, 76, null, 77, null, 76, 72, null, 69, 72, null,
  74, null, 77, 81, null, 79, 77, 74, 76, null, 79, null, 81, null, 77, null,
]

const NB_MELODY_C: Array<number | null> = [
  70, null, 74, null, 77, null, 74, 70, 72, null, 76, null, 79, null, 76, null,
  74, null, 77, 79, null, 81, 79, 77, 79, null, 76, 74, 72, null, 76, null,
]

// 2. TURBO HYPERDRIVE — Synthwave (132 BPM, E minor)
const TH_SECTIONS = {
  A: {
    bass: [40, 36, 43, 38], // E C G D
    chords: [
      [55, 59, 64],
      [55, 60, 64],
      [55, 59, 62],
      [54, 57, 62],
    ],
  },
  B: {
    bass: [36, 38, 40, 35], // C D E B
    chords: [
      [55, 60, 64],
      [54, 57, 62],
      [55, 59, 64],
      [54, 59, 62],
    ],
  },
  C: {
    bass: [33, 35, 36, 38], // A B C D
    chords: [
      [52, 57, 60],
      [54, 59, 62],
      [55, 60, 64],
      [57, 62, 66],
    ],
  },
}

const TH_LEAD_A: Array<number | null> = [
  76, null, 74, null, 71, null, 74, 76, 79, null, 78, null, 76, null, 74, null,
  72, null, 74, null, 76, null, 79, null, 76, null, 74, 72, 71, null, 74, null,
  79, null, 78, null, 74, null, 71, 74, 76, null, 79, null, 83, null, 79, null,
  78, null, 76, null, 74, null, 69, null, 74, null, 76, null, 78, null, 81, null,
]

const TH_LEAD_B: Array<number | null> = [
  84, null, 83, null, 79, null, 76, 79, 84, null, 83, 79, 76, null, 79, null,
  81, null, 78, null, 74, null, 78, 81, 86, null, 83, null, 81, null, 78, null,
  83, null, 79, null, 76, null, 79, 83, 88, null, 86, null, 83, null, 79, null,
  83, null, 81, null, 78, null, 74, null, 78, null, 81, null, 83, null, 78, null,
]

// 3. COSMIC GROOVE — Future Bass (116 BPM, C major / A minor)
const CG_SECTIONS = {
  A: {
    bass: [41, 43, 40, 45], // F G E A
    chords: [
      [57, 60, 64, 67],
      [59, 62, 64, 67],
      [55, 59, 62, 67],
      [55, 60, 64, 71],
    ],
  },
  B: {
    bass: [38, 43, 36, 45], // D G C A
    chords: [
      [53, 57, 60, 64],
      [55, 59, 62, 69],
      [55, 59, 62, 67],
      [57, 62, 64, 67],
    ],
  },
  C: {
    bass: [41, 40, 38, 43], // F E D G
    chords: [
      [57, 60, 64, 69],
      [55, 59, 62, 67],
      [53, 57, 60, 64],
      [55, 59, 62, 65],
    ],
  },
}

const CG_KALIMBA_A: Array<number | null> = [
  76, null, null, 72, null, 74, 76, null, 79, null, 76, null, 72, null, 71, null,
  74, null, null, 71, null, 72, 74, null, 76, null, 74, null, 71, null, 69, null,
  72, null, 76, null, 79, null, 76, null, 74, null, 71, null, 72, null, 74, null,
  76, null, 79, null, 81, null, 79, null, 76, null, 74, null, 72, null, null, null,
]

const CG_KALIMBA_B: Array<number | null> = [
  81, null, 79, null, 76, null, 79, 81, 84, null, 81, null, 79, null, 76, null,
  79, null, 76, null, 74, null, 76, 79, 81, null, 79, null, 74, null, 71, null,
  76, null, 79, null, 83, null, 81, null, 79, null, 76, null, 74, null, 76, null,
  81, null, 79, null, 76, null, 74, null, 76, null, 79, null, 81, null, null, null,
]

// 4. FESTA NA ARENA — Samba-Electro (128 BPM, G major)
const CA_SECTIONS = {
  A: {
    bass: [43, 40, 36, 38], // G E C D
    chords: [
      [55, 59, 62, 66],
      [55, 59, 62, 64],
      [52, 55, 59, 64],
      [54, 57, 60, 64],
    ],
  },
  B: {
    bass: [36, 38, 35, 40], // C D B E
    chords: [
      [55, 60, 64, 67],
      [57, 62, 66, 69],
      [54, 59, 62, 66],
      [55, 59, 62, 67],
    ],
  },
  C: {
    bass: [33, 35, 36, 38], // A B C D
    chords: [
      [55, 60, 64, 67],
      [54, 59, 62, 66],
      [55, 59, 62, 64],
      [54, 57, 60, 66],
    ],
  },
}

const CA_MARIMBA_A: Array<number | null> = [
  79, null, 76, 74, null, 76, 79, null, 83, null, 79, 76, null, 74, 71, null,
  76, null, 74, 71, null, 74, 76, null, 79, null, 76, 74, null, 71, 67, null,
  76, null, 79, null, 81, 79, 76, null, 79, null, 83, null, 81, null, 79, null,
  78, null, 74, 76, null, 78, 81, null, 79, null, 76, 74, 78, null, 79, null,
]

const CA_MARIMBA_B: Array<number | null> = [
  84, null, 83, 79, null, 79, 83, 84, 86, null, 84, 83, null, 79, 76, null,
  81, null, 78, 74, null, 78, 81, null, 86, null, 83, 81, null, 78, 74, null,
  83, null, 79, 78, null, 79, 83, null, 81, null, 79, 76, null, 74, 76, null,
  79, null, 83, 86, null, 84, 83, 79, 81, null, 78, null, 79, null, null, null,
]

// 5. PIXEL COBRA 16-BIT — Chiptune Pop (138 BPM, C major)
const PC_SECTIONS = {
  A: {
    bass: [36, 43, 45, 41], // C G A F
    chords: [
      [60, 64, 67],
      [59, 62, 67],
      [60, 64, 69],
      [57, 60, 65],
    ],
  },
  B: {
    bass: [41, 43, 40, 45], // F G E A
    chords: [
      [57, 60, 65],
      [59, 62, 67],
      [59, 64, 67],
      [60, 64, 69],
    ],
  },
  C: {
    bass: [38, 41, 43, 43], // D F G G7
    chords: [
      [57, 62, 65],
      [57, 60, 65],
      [59, 62, 67],
      [59, 65, 67],
    ],
  },
}

const PC_LEAD_A: Array<number | null> = [
  72, 76, 79, null, 84, null, 79, 76, 79, null, 76, 74, 72, null, 76, null,
  74, 79, 83, null, 81, null, 79, 74, 76, null, 74, 71, 74, null, 79, null,
  76, 81, 84, null, 83, null, 81, 76, 79, null, 76, 72, 76, null, 81, null,
  77, 81, 84, null, 86, null, 84, 81, 79, null, 76, 74, 76, null, 79, null,
]

const PC_LEAD_B: Array<number | null> = [
  81, 84, 88, null, 84, 81, 77, null, 81, 84, 86, null, 84, 81, 79, null,
  79, 83, 86, null, 83, 79, 74, null, 79, 83, 84, null, 83, 79, 76, null,
  83, 86, 88, null, 86, 83, 79, null, 81, 84, 86, null, 84, 81, 76, null,
  84, null, 83, 81, 79, null, 76, 79, 81, null, 83, null, 84, null, 79, null,
]

// 6. ARENA DOS TITÃS — Electro Épico (126 BPM, C minor)
const BC_SECTIONS = {
  A: {
    bass: [36, 32, 39, 34], // C Ab Eb Bb
    chords: [
      [55, 60, 63],
      [56, 60, 63],
      [55, 58, 63],
      [53, 58, 62],
    ],
  },
  B: {
    bass: [41, 36, 32, 43], // F C Ab G
    chords: [
      [56, 60, 65],
      [55, 60, 63],
      [56, 60, 63],
      [55, 59, 62],
    ],
  },
  C: {
    bass: [32, 34, 36, 43], // Ab Bb C G
    chords: [
      [56, 60, 63],
      [58, 62, 65],
      [55, 60, 63],
      [55, 59, 62],
    ],
  },
}

const BC_BRASS_A: Array<number | null> = [
  72, null, null, 74, 75, null, 74, 72, 79, null, 77, null, 75, null, 74, null,
  75, null, null, 77, 79, null, 77, 75, 72, null, 75, null, 79, null, null, null,
  79, null, 77, 75, 74, null, 75, 79, 82, null, 79, null, 77, null, 75, null,
  74, null, 70, null, 74, null, 77, null, 75, null, 74, null, 72, null, 74, null,
]

const BC_BRASS_B: Array<number | null> = [
  77, null, null, 79, 80, null, 79, 77, 84, null, 80, null, 77, null, 79, null,
  79, null, 75, null, 72, null, 75, 79, 82, null, 79, null, 75, null, 74, null,
  80, null, 79, 77, 75, null, 77, 80, 84, null, 80, null, 79, null, 77, null,
  79, null, 77, null, 74, null, 71, null, 74, null, 79, null, 83, null, 79, null,
]

const SNAKE_MUSIC_COMPOSITIONS: Record<SnakeConcreteMusicTrackId, SnakeMusicComposition> = {
  neon_bounce: {
    bpm: 124,
    swing: 0.14,
    filterCutoff: 3400,
    playStep(ctx, bus, step, time, stepDur, intensity) {
      const bar = Math.floor(step / 16) % 16
      const section = Math.floor(bar / 4) // 0=A, 1=A', 2=B, 3=C
      const barInSec = bar % 4
      const s = step % 16
      const high = isHighEnergy(intensity)
      const secData = section === 2 ? NB_SECTIONS.B : section === 3 ? NB_SECTIONS.C : NB_SECTIONS.A
      const bassNote = secData.bass[barInSec]
      const chord = secData.chords[barInSec]

      // Punchy funk drums
      const kickHits = s === 0 || s === 4 || s === 8 || s === 12 || (s === 10 && high) || (section >= 1 && s === 14 && barInSec % 2 === 1)
      if (kickHits) playKick(ctx, bus, time, high ? 0.08 : 0.072, intensity === 'final_rush' ? 1.08 : 1.0)
      if (s === 4 || s === 12) {
        playClap(ctx, bus, time, 0.036)
        if (section >= 1 || high) playSnare(ctx, bus, time, 0.032)
      }
      if (s === 2 || s === 6 || s === 10 || s === 14) {
        playHat(ctx, bus, time, high ? 0.022 : 0.017, s === 10 || (high && s === 14))
      } else if (section >= 1 || high) {
        playHat(ctx, bus, time, 0.009, false)
      }
      if (barInSec === 3 && s >= 12 && (section === 1 || section === 3)) {
        playTomFill(ctx, bus, time, 220 - (s - 12) * 28, 0.046)
      }

      // Rubbery slap-funk bass with octave pops
      const bassPattern: Record<number, number> = {
        0: 0,
        3: 12,
        6: 0,
        8: 7,
        10: 12,
        13: 0,
        14: 10,
      }
      if (s in bassPattern) {
        const semi = bassPattern[s]
        const dur = s === 0 || s === 6 ? stepDur * 1.9 : stepDur * 1.15
        playFunkBass(ctx, bus, time, midi(bassNote + semi), dur, 0.06, semi === 12 ? 1.3 : 1.0)
      }

      // Warm pad bed on chord change + offbeat electric chord stabs
      if (s === 0) {
        playWarmPad(ctx, bus, time, chord.map(midi), stepDur * 14, 0.016, 1500)
      }
      if (s === 2 || s === 6 || (section >= 1 && s === 11) || (high && s === 14)) {
        playStabChord(ctx, bus, time, chord.map(midi), stepDur * 1.1, section === 2 ? 0.022 : 0.017)
      }

      // Catchy marimba + neon lead melody (evolves per section)
      if (intensity !== 'chill') {
        const melIdx = (barInSec * 16 + s) % 64
        const melNote =
          section === 2
            ? NB_MELODY_B[melIdx]
            : section === 3
              ? NB_MELODY_C[melIdx % NB_MELODY_C.length]
              : NB_MELODY_A[melIdx]
        if (melNote) {
          playMarimbaPluck(ctx, bus, time, midi(melNote), stepDur * 2.1, 0.042, true)
          if (section === 2 || high) {
            playArcadeLead(ctx, bus, time, midi(melNote), stepDur * 1.45, 0.022, 'triangle', 5)
          }
        }
      }

      // Sparkling 16th neon arp counter-line in hype / boss / final_rush / A'
      if ((high || section === 1) && s % 2 === 1) {
        const arpNote = chord[Math.floor(s / 2) % chord.length] + 12
        playMarimbaPluck(ctx, bus, time, midi(arpNote), stepDur * 0.9, high ? 0.018 : 0.012, true)
      }
    },
  },

  turbo_hyperdrive: {
    bpm: 132,
    swing: 0.04,
    filterCutoff: 3900,
    playStep(ctx, bus, step, time, stepDur, intensity) {
      const bar = Math.floor(step / 16) % 16
      const section = Math.floor(bar / 4)
      const barInSec = bar % 4
      const s = step % 16
      const high = isHighEnergy(intensity)
      const secData = section === 2 ? TH_SECTIONS.B : section === 3 ? TH_SECTIONS.C : TH_SECTIONS.A
      const bassRoot = secData.bass[barInSec]
      const chord = secData.chords[barInSec]

      // Driving four-on-the-floor synthwave kit
      if (s % 4 === 0) playKick(ctx, bus, time, 0.08, 1.08)
      if (s === 4 || s === 12) {
        playSnare(ctx, bus, time, 0.048)
        playClap(ctx, bus, time, 0.028)
      }
      if (s % 2 === 0) {
        playHat(ctx, bus, time, high ? 0.02 : 0.015, s % 4 === 2)
      } else if (high || section >= 1) {
        playShaker(ctx, bus, time, 0.012)
      }
      if (barInSec === 3 && s >= 12 && (section === 1 || section === 3)) {
        playTomFill(ctx, bus, time, 250 - (s - 12) * 32, 0.05)
      }

      // Rolling 8th-note octave synthwave bass
      if (s % 2 === 0) {
        const oct = s % 4 === 2 ? 12 : 0
        playFunkBass(ctx, bus, time, midi(bassRoot + oct), stepDur * 1.65, 0.058, oct === 12 ? 1.25 : 0.95)
      }

      // Wide retro pad swell
      if (s === 0) {
        playWarmPad(ctx, bus, time, chord.map(midi), stepDur * 15, 0.02, 1850)
      }

      // Laser-bell 16th arp sparkle
      const arpNote = chord[s % chord.length] + (s % 8 >= 4 ? 24 : 12)
      playMarimbaPluck(ctx, bus, time, midi(arpNote), stepDur * 0.95, section >= 1 || high ? 0.021 : 0.014, true)

      // Soaring retro synthwave lead
      if (intensity !== 'chill') {
        const leadIdx = (barInSec * 16 + s) % 64
        const lead = section === 2 || section === 3 ? TH_LEAD_B[leadIdx] : TH_LEAD_A[leadIdx]
        if (lead) {
          playArcadeLead(ctx, bus, time, midi(lead), stepDur * 1.85, 0.032, 'sawtooth', 7)
        }
      }
    },
  },

  cosmic_groove: {
    bpm: 116,
    swing: 0.1,
    filterCutoff: 3000,
    playStep(ctx, bus, step, time, stepDur, intensity) {
      const bar = Math.floor(step / 16) % 16
      const section = Math.floor(bar / 4)
      const barInSec = bar % 4
      const s = step % 16
      const high = isHighEnergy(intensity)
      const secData = section === 2 ? CG_SECTIONS.B : section === 3 ? CG_SECTIONS.C : CG_SECTIONS.A
      const bassRoot = secData.bass[barInSec]
      const chord = secData.chords[barInSec]

      // Smooth modern future-bass groove
      if (s === 0 || s === 6 || (high && s === 10) || (section >= 1 && s === 14 && barInSec % 2 === 1)) {
        playKick(ctx, bus, time, 0.068, 0.92)
      }
      if (s === 4 || s === 12) playClap(ctx, bus, time, 0.032)
      if (s % 2 === 0) playShaker(ctx, bus, time, s % 4 === 2 ? 0.016 : 0.009)
      if (high && s % 2 === 1) playHat(ctx, bus, time, 0.011, false)
      if (barInSec === 3 && s >= 12 && (section === 1 || section === 3)) {
        playTomFill(ctx, bus, time, 200 - (s - 12) * 24, 0.036)
      }

      // Warm sub-funk bass
      if (s === 0 || s === 6 || s === 10 || s === 13) {
        const semi = s === 10 ? 7 : s === 13 ? 12 : 0
        playFunkBass(ctx, bus, time, midi(bassRoot + semi), stepDur * 2.2, 0.052, 0.85)
      }

      // Lush space-oceanic pads
      if (s === 0 || (section === 2 && s === 8)) {
        playWarmPad(ctx, bus, time, chord.map(midi), stepDur * (section === 2 ? 7 : 14), 0.021, 1450)
      }

      // Crystalline kalimba melody echoing in tempo delay
      if (intensity !== 'chill') {
        const idx = (barInSec * 16 + s) % 64
        const kalNote = section === 2 ? CG_KALIMBA_B[idx] : CG_KALIMBA_A[idx]
        if (kalNote) {
          playMarimbaPluck(ctx, bus, time, midi(kalNote), stepDur * 2.6, 0.044, true)
          if (section === 2 || high) {
            playMarimbaPluck(ctx, bus, time, midi(kalNote + 12), stepDur * 1.4, 0.016, true)
          }
        }
      }

      // Soft twinkling chord chime on beat 1 of section B/C
      if ((section >= 1 || high) && (s === 3 || s === 11)) {
        playStabChord(ctx, bus, time, chord.map(midi), stepDur * 1.4, 0.014)
      }
    },
  },

  carnaval_arcade: {
    bpm: 128,
    swing: 0.12,
    filterCutoff: 3600,
    playStep(ctx, bus, step, time, stepDur, intensity) {
      const bar = Math.floor(step / 16) % 16
      const section = Math.floor(bar / 4)
      const barInSec = bar % 4
      const s = step % 16
      const high = isHighEnergy(intensity)
      const secData = section === 2 ? CA_SECTIONS.B : section === 3 ? CA_SECTIONS.C : CA_SECTIONS.A
      const bassRoot = secData.bass[barInSec]
      const chord = secData.chords[barInSec]

      // Syncopated Brazilian surdo-bounce kick pattern
      if (s === 0 || s === 4 || s === 7 || s === 11 || s === 14) {
        playKick(ctx, bus, time, s === 0 || s === 4 ? 0.074 : 0.056, s === 7 ? 1.06 : 0.96)
      }
      if (s === 4 || s === 12) playClap(ctx, bus, time, 0.036)
      // Tamborim-inspired shaker/hat groove
      if (s === 2 || s === 3 || s === 6 || s === 10 || s === 12 || s === 15) {
        playShaker(ctx, bus, time, s === 3 || s === 15 ? 0.017 : 0.012)
      }
      if (high && s % 2 === 1) {
        playHat(ctx, bus, time, 0.014, s === 7 || s === 15)
      }
      if (barInSec === 3 && s >= 12 && (section === 1 || section === 3)) {
        playTomFill(ctx, bus, time, 270 - (s - 12) * 34, 0.05)
      }

      // Joyful bouncy bass
      const bassHits: Record<number, number> = { 0: 0, 3: 7, 6: 0, 8: 12, 11: 7, 14: 0 }
      if (s in bassHits) {
        playFunkBass(ctx, bus, time, midi(bassRoot + bassHits[s]), stepDur * 1.4, 0.056, 1.05)
      }

      if (s === 0) {
        playWarmPad(ctx, bus, time, chord.map(midi), stepDur * 13, 0.014, 1650)
      }
      if (s === 2 || s === 6 || s === 9 || s === 14) {
        playStabChord(ctx, bus, time, chord.map(midi), stepDur * 0.9, 0.019)
      }

      // Festive marimba lead
      if (intensity !== 'chill') {
        const idx = (barInSec * 16 + s) % 64
        const mNote = section === 2 ? CA_MARIMBA_B[idx] : CA_MARIMBA_A[idx]
        if (mNote) {
          playMarimbaPluck(ctx, bus, time, midi(mNote), stepDur * 1.9, 0.048, true)
          if (high || section === 2) {
            playArcadeLead(ctx, bus, time, midi(mNote), stepDur * 1.15, 0.02, 'triangle', 4)
          }
        }
      }
    },
  },

  pixel_cobra: {
    bpm: 138,
    swing: 0.0,
    filterCutoff: 4200,
    playStep(ctx, bus, step, time, stepDur, intensity) {
      const bar = Math.floor(step / 16) % 16
      const section = Math.floor(bar / 4)
      const barInSec = bar % 4
      const s = step % 16
      const high = isHighEnergy(intensity)
      const secData = section === 2 ? PC_SECTIONS.B : section === 3 ? PC_SECTIONS.C : PC_SECTIONS.A
      const bassRoot = secData.bass[barInSec]
      const chord = secData.chords[barInSec]

      // Classic 16-bit upbeat drums
      if (s === 0 || s === 4 || s === 8 || s === 10 || s === 12) {
        playKick(ctx, bus, time, s === 10 ? 0.048 : 0.066, 1.1)
      }
      if (s === 4 || s === 12) playSnare(ctx, bus, time, 0.042)
      if (s % 2 === 1) playHat(ctx, bus, time, high ? 0.018 : 0.013, s === 15)
      if (barInSec === 3 && s >= 12 && (section === 1 || section === 3)) {
        playTomFill(ctx, bus, time, 310 - (s - 12) * 38, 0.044)
      }

      // Energetic bouncy triangle/saw console bass
      if (s % 2 === 0) {
        const semi = s % 8 === 4 ? 7 : s % 4 === 2 ? 12 : 0
        playFunkBass(ctx, bus, time, midi(bassRoot + semi), stepDur * 1.4, 0.05, 1.1)
      }

      // Fast shimmering chiptune chord arps
      if (s % 2 === 0 || high) {
        const arpF = chord[s % chord.length] + 12
        playArcadeLead(ctx, bus, time, midi(arpF), stepDur * 0.72, high ? 0.015 : 0.011, 'square', 3)
      }

      // Upbeat harmonized arcade melody
      if (intensity !== 'chill') {
        const idx = (barInSec * 16 + s) % 64
        const lead = section === 2 ? PC_LEAD_B[idx] : PC_LEAD_A[idx]
        if (lead) {
          playArcadeLead(ctx, bus, time, midi(lead), stepDur * 1.3, 0.025, 'square', 4)
          if (section === 2 || high) {
            playMarimbaPluck(ctx, bus, time, midi(lead - 5), stepDur * 1.1, 0.019, false)
          }
        }
      }
    },
  },

  boss_colosso: {
    bpm: 126,
    swing: 0.02,
    filterCutoff: 3600,
    playStep(ctx, bus, step, time, stepDur, intensity) {
      const bar = Math.floor(step / 16) % 16
      const section = Math.floor(bar / 4)
      const barInSec = bar % 4
      const s = step % 16
      const high = isHighEnergy(intensity)
      const secData = section === 2 ? BC_SECTIONS.B : section === 3 ? BC_SECTIONS.C : BC_SECTIONS.A
      const bassRoot = secData.bass[barInSec]
      const chord = secData.chords[barInSec]

      // Heavy stadium electro beat
      if (s % 4 === 0 || (high && s === 14)) {
        playKick(ctx, bus, time, 0.086, 1.12)
      }
      if (s === 4 || s === 12) {
        playSnare(ctx, bus, time, 0.052)
        playClap(ctx, bus, time, 0.036)
      }
      if (s % 2 === 1 || high) {
        playHat(ctx, bus, time, s % 2 === 1 ? 0.02 : 0.01, s === 15)
      }
      if (barInSec === 3 && s >= 12 && (section === 1 || section === 3)) {
        playTomFill(ctx, bus, time, 230 - (s - 12) * 30, 0.056)
      }

      // Driving electro ostinato bass
      const ost = s % 4 === 2 ? 12 : s === 14 ? 10 : 0
      if (s % 2 === 0 || (high && s % 4 === 3)) {
        playFunkBass(ctx, bus, time, midi(bassRoot + ost), stepDur * 1.45, 0.064, high ? 1.3 : 1.05)
      }

      // Heroic synth-pad & dramatic low stabs during boss / final_rush
      if (s === 0) {
        playWarmPad(ctx, bus, time, chord.map(midi), stepDur * 14, 0.022, 1900)
      }
      if (high && (s === 0 || s === 6 || s === 10)) {
        playStabChord(ctx, bus, time, chord.map(n => midi(n - 12)), stepDur * 1.25, 0.026)
      } else if (s === 0 || s === 6) {
        playStabChord(ctx, bus, time, chord.map(midi), stepDur * 1.1, 0.019)
      }

      // Heroic brass-synth fanfare motif
      if (intensity !== 'chill') {
        const idx = (barInSec * 16 + s) % 64
        const brass = section === 2 ? BC_BRASS_B[idx] : BC_BRASS_A[idx]
        if (brass) {
          playArcadeLead(ctx, bus, time, midi(brass), stepDur * 2.0, 0.031, 'sawtooth', 8)
        }
      }
    },
  },
}

// ============================================================
// Random Track Selection & Lookahead Scheduler
// ============================================================

function pickRandomConcreteTrack(): SnakeConcreteMusicTrackId {
  const pool =
    CONCRETE_SNAKE_MUSIC_TRACK_IDS.length > 1 && lastRandomPick
      ? CONCRETE_SNAKE_MUSIC_TRACK_IDS.filter(id => id !== lastRandomPick)
      : CONCRETE_SNAKE_MUSIC_TRACK_IDS
  const chosen = pool[Math.floor(Math.random() * pool.length)] || DEFAULT_SNAKE_MUSIC_TRACK_ID
  lastRandomPick = chosen
  return chosen
}

function resolveConcreteTrack(
  setting: SnakeMusicTrackId,
  forceNewRandom = false
): SnakeConcreteMusicTrackId {
  if (setting === 'aleatorio') {
    if (forceNewRandom || !resolvedConcreteTrack) {
      resolvedConcreteTrack = pickRandomConcreteTrack()
    }
    return resolvedConcreteTrack
  }
  resolvedConcreteTrack = setting
  return setting
}

function clearSchedulerTimer() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer)
    schedulerTimer = null
  }
}

function startSchedulerLoop(concreteTrack: SnakeConcreteMusicTrackId, bypassMute: boolean) {
  clearSchedulerTimer()
  ensureVisibilityListener()
  const comp =
    SNAKE_MUSIC_COMPOSITIONS[concreteTrack] || SNAKE_MUSIC_COMPOSITIONS[DEFAULT_SNAKE_MUSIC_TRACK_ID]
  const ctx = getAudioContext(bypassMute)
  if (ctx) {
    applyBusParameters(ctx, comp, true)
    nextNoteTime = ctx.currentTime + 0.05
  }

  schedulerTimer = setInterval(() => {
    if (!isPlaying) return
    if (typeof document !== 'undefined' && document.hidden) {
      hiddenWhilePlaying = true
      return
    }
    if (!bypassMute && (!activeMusicEnabled || isPlayMuted() || isSnakeMusicMuted())) {
      return
    }
    const ac = getAudioContext(bypassMute)
    if (!ac) return
    if (ac.state === 'suspended') {
      nextNoteTime = ac.currentTime + 0.05
      return
    }
    if (hiddenWhilePlaying) {
      hiddenWhilePlaying = false
      nextNoteTime = ac.currentTime + 0.05
    }
    if (nextNoteTime < ac.currentTime - 0.1) {
      nextNoteTime = ac.currentTime + 0.04
    }

    const bus = getMusicBus(ac)
    const activeComp =
      SNAKE_MUSIC_COMPOSITIONS[resolvedConcreteTrack || concreteTrack] ||
      SNAKE_MUSIC_COMPOSITIONS[DEFAULT_SNAKE_MUSIC_TRACK_ID]
    const p = INTENSITY_PARAMS[currentIntensity] || INTENSITY_PARAMS.normal

    while (nextNoteTime < ac.currentTime + SCHEDULE_AHEAD_SEC) {
      const stepDur = 60 / (activeComp.bpm * p.tempoMult) / 4
      const swingOffset = currentStep % 2 === 1 ? activeComp.swing * stepDur : 0
      activeComp.playStep(ac, bus, currentStep, nextNoteTime + swingOffset, stepDur, currentIntensity)
      nextNoteTime += stepDur
      currentStep = (currentStep + 1) % TOTAL_STEPS
    }
  }, LOOKAHEAD_MS)
}

// ============================================================
// Public Control & Lifecycle API
// ============================================================

export function isSnakeMusicMuted(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(MUSIC_MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setSnakeMusicMuted(muted: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(MUSIC_MUTE_KEY, muted ? '1' : '0')
  } catch {}
  if (muted && !isPreviewMode) {
    stopSnakeMusic(0.12)
  }
}

export function unlockSnakeMusicAudio(): void {
  if (typeof window === 'undefined') return
  const ctx = getAudioContext(isPreviewMode)
  if (!ctx) return
  if (ctx.state === 'suspended') {
    void ctx.resume().then(() => {
      if (isPlaying && musicCtx) {
        nextNoteTime = musicCtx.currentTime + 0.04
      }
    }).catch(() => {})
  } else if (isPlaying && nextNoteTime < ctx.currentTime) {
    nextNoteTime = ctx.currentTime + 0.04
  }
}

export function getActiveSnakeMusicTrack(): SnakeMusicTrackId {
  return activeTrackSetting
}

export function getResolvedSnakeMusicTrack(): SnakeConcreteMusicTrackId | null {
  return resolvedConcreteTrack
}

export function startSnakeMusic(options?: {
  track?: SnakeMusicTrackId
  enabled?: boolean
  intensity?: SnakeMusicIntensity
}): void {
  if (options?.enabled !== undefined) {
    activeMusicEnabled = Boolean(options.enabled)
  }
  if (options?.track !== undefined) {
    activeTrackSetting = normalizeSnakeMusicTrackId(options.track)
  }
  if (options?.intensity !== undefined) {
    currentIntensity = options.intensity
  }
  if (typeof window === 'undefined') return
  if (!activeMusicEnabled || isPlayMuted() || isSnakeMusicMuted()) {
    if (!isPreviewMode) stopSnakeMusic(0.12)
    return
  }

  const prevConcrete = resolvedConcreteTrack
  const nextConcrete = resolveConcreteTrack(
    activeTrackSetting,
    activeTrackSetting === 'aleatorio' && !isPlaying
  )

  if (isPlaying && !isPreviewMode && prevConcrete === nextConcrete) {
    setSnakeMusicIntensity(currentIntensity)
    return
  }

  isPreviewMode = false
  isPlaying = true
  currentStep = 0
  startSchedulerLoop(nextConcrete, false)
}

export function syncSnakeMusicConfig(options: {
  enabled: boolean
  track: SnakeMusicTrackId
  autoStartIfAllowed?: boolean
  intensity?: SnakeMusicIntensity
}): void {
  const prevSetting = activeTrackSetting
  const prevConcrete = resolvedConcreteTrack
  activeMusicEnabled = Boolean(options.enabled)
  activeTrackSetting = normalizeSnakeMusicTrackId(options.track)
  if (options.intensity !== undefined) {
    currentIntensity = options.intensity
  }

  if (!activeMusicEnabled) {
    if (!isPreviewMode) stopSnakeMusic(0.15)
    return
  }

  const nextConcrete = resolveConcreteTrack(
    activeTrackSetting,
    activeTrackSetting === 'aleatorio' && prevSetting !== 'aleatorio'
  )

  if (isPreviewMode) return

  if (isPlaying) {
    if (prevConcrete !== nextConcrete) {
      currentStep = 0
      startSchedulerLoop(nextConcrete, false)
    } else if (musicCtx) {
      const comp =
        SNAKE_MUSIC_COMPOSITIONS[nextConcrete] || SNAKE_MUSIC_COMPOSITIONS[DEFAULT_SNAKE_MUSIC_TRACK_ID]
      applyBusParameters(musicCtx, comp, true)
    }
    return
  }

  if (options.autoStartIfAllowed && !isPlayMuted() && !isSnakeMusicMuted()) {
    isPlaying = true
    currentStep = 0
    startSchedulerLoop(nextConcrete, false)
  }
}

export function setSnakeMusicIntensity(intensity: SnakeMusicIntensity): void {
  currentIntensity = intensity
  if (!isPlaying || !musicCtx || !resolvedConcreteTrack) return
  const comp =
    SNAKE_MUSIC_COMPOSITIONS[resolvedConcreteTrack] ||
    SNAKE_MUSIC_COMPOSITIONS[DEFAULT_SNAKE_MUSIC_TRACK_ID]
  applyBusParameters(musicCtx, comp, true)
}

export function setSnakeMusicDucked(ducked: boolean): void {
  isDucked = ducked
  if (!isPlaying || !musicCtx || !busNodes) return
  try {
    busNodes.masterGain.gain.setTargetAtTime(getTargetMasterGain(), musicCtx.currentTime, 0.08)
  } catch {}
}

export function duckSnakeMusicBriefly(durationSec = 0.4): void {
  if (!isPlaying || !musicCtx || !busNodes) return
  if (duckTimer) clearTimeout(duckTimer)
  setSnakeMusicDucked(true)
  duckTimer = setTimeout(() => {
    duckTimer = null
    setSnakeMusicDucked(false)
  }, Math.max(80, Math.round(durationSec * 1000)))
}

export function stopSnakeMusic(fadeSec = 0.15): void {
  isPlaying = false
  isPreviewMode = false
  hiddenWhilePlaying = false
  if (duckTimer) {
    clearTimeout(duckTimer)
    duckTimer = null
  }
  isDucked = false
  clearSchedulerTimer()
  if (musicCtx && busNodes) {
    try {
      const now = musicCtx.currentTime
      busNodes.masterGain.gain.cancelScheduledValues(now)
      busNodes.masterGain.gain.setTargetAtTime(0.0001, now, Math.max(0.02, fadeSec / 3))
    } catch {}
  }
}

export function previewSnakeMusicTrack(
  track: SnakeConcreteMusicTrackId,
  intensity: SnakeMusicIntensity = 'normal'
): void {
  if (typeof window === 'undefined') return
  const safeTrack = CONCRETE_SNAKE_MUSIC_TRACK_IDS.includes(track)
    ? track
    : DEFAULT_SNAKE_MUSIC_TRACK_ID
  clearSchedulerTimer()
  isPreviewMode = true
  isPlaying = true
  isDucked = false
  currentIntensity = intensity
  currentStep = 0
  resolvedConcreteTrack = safeTrack
  startSchedulerLoop(safeTrack, true)
}

export function stopSnakeMusicPreview(): void {
  if (isPreviewMode) {
    stopSnakeMusic(0.1)
  }
}
