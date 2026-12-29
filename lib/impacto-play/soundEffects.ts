'use client'

import { triggerHaptic } from '@/lib/utils/haptics'

const MUTE_KEY = 'impacto_play_muted'

let audioCtx: AudioContext | null = null

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (isPlayMuted()) return null
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext
      if (Ctx) audioCtx = new Ctx()
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {})
    }
    return audioCtx
  } catch {
    return null
  }
}

export function isPlayMuted(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

export function setPlayMuted(muted: boolean) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  } catch {}
}

function tone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainValue = 0.12,
  delaySec = 0
) {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    const start = ctx.currentTime + delaySec
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, start)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(gainValue, start + 0.015)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + durationSec + 0.02)
  } catch {}
}

function sweepTone(
  fromFreq: number,
  toFreq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.12,
  delaySec = 0
) {
  const ctx = getAudioContext()
  if (!ctx) return
  try {
    const start = ctx.currentTime + delaySec
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(Math.max(20, fromFreq), start)
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), start + durationSec)
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + Math.min(0.04, durationSec * 0.25))
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + durationSec + 0.02)
  } catch {}
}

export const playSfx = {
  click() {
    tone(520, 0.06, 'triangle', 0.07)
    void triggerHaptic('selection')
  },
  questionStart() {
    tone(392, 0.09, 'triangle', 0.08, 0)
    tone(523.25, 0.1, 'triangle', 0.09, 0.06)
    tone(659.25, 0.16, 'sine', 0.1, 0.12)
    void triggerHaptic('selection')
  },
  lockIn() {
    tone(480, 0.07, 'triangle', 0.1, 0)
    tone(720, 0.12, 'sine', 0.11, 0.05)
    void triggerHaptic('impactLight')
  },
  reveal(hasSuccess = true) {
    if (hasSuccess) {
      tone(440, 0.1, 'triangle', 0.1, 0)
      tone(554.37, 0.12, 'triangle', 0.11, 0.08)
      tone(659.25, 0.14, 'triangle', 0.12, 0.16)
      tone(880, 0.28, 'sine', 0.13, 0.24)
    } else {
      tone(392, 0.14, 'triangle', 0.09, 0)
      tone(329.63, 0.22, 'sine', 0.1, 0.12)
    }
    void triggerHaptic(hasSuccess ? 'success' : 'warning')
  },
  tick(urgent = false) {
    tone(urgent ? 880 : 660, 0.05, 'square', urgent ? 0.06 : 0.03)
  },
  correct(streak = 1) {
    const boost = Math.min(streak - 1, 5) * 35
    tone(523.25 + boost, 0.12, 'triangle', 0.14, 0)
    tone(659.25 + boost, 0.14, 'triangle', 0.14, 0.08)
    tone(783.99 + boost, 0.24, 'sine', 0.16, 0.16)
    void triggerHaptic('success')
  },
  wrong() {
    tone(220, 0.16, 'sawtooth', 0.09, 0)
    tone(165, 0.24, 'sawtooth', 0.09, 0.12)
    void triggerHaptic('error')
  },
  power() {
    tone(440, 0.08, 'sine', 0.11, 0)
    tone(660, 0.09, 'sine', 0.11, 0.06)
    tone(990, 0.16, 'triangle', 0.13, 0.12)
    void triggerHaptic('impactMedium')
  },
  powerMaxBet() {
    tone(392, 0.08, 'triangle', 0.12, 0)
    tone(523.25, 0.09, 'triangle', 0.13, 0.06)
    tone(783.99, 0.11, 'triangle', 0.14, 0.12)
    tone(1174.66, 0.24, 'sine', 0.15, 0.18)
    void triggerHaptic('impactHeavy')
  },
  maxBetLost() {
    tone(310, 0.14, 'sawtooth', 0.09, 0)
    tone(220, 0.18, 'sawtooth', 0.09, 0.1)
    tone(130, 0.3, 'triangle', 0.1, 0.22)
    void triggerHaptic('error')
  },
  powerBulletTime() {
    tone(980, 0.07, 'sine', 0.09, 0)
    tone(660, 0.11, 'sine', 0.1, 0.05)
    tone(440, 0.18, 'triangle', 0.11, 0.11)
    tone(880, 0.16, 'sine', 0.11, 0.21)
    void triggerHaptic('impactMedium')
  },
  powerPhoenix() {
    tone(349.23, 0.1, 'triangle', 0.11, 0)
    tone(440, 0.11, 'triangle', 0.12, 0.06)
    tone(587.33, 0.13, 'triangle', 0.13, 0.12)
    tone(880, 0.22, 'sine', 0.15, 0.18)
    tone(1174.66, 0.26, 'sine', 0.12, 0.24)
    void triggerHaptic('impactHeavy')
  },
  powerTrapRadar() {
    tone(740, 0.06, 'sine', 0.1, 0)
    tone(987.77, 0.07, 'sine', 0.1, 0.07)
    tone(740, 0.06, 'sine', 0.09, 0.14)
    tone(1174.66, 0.18, 'triangle', 0.12, 0.2)
    void triggerHaptic('impactLight')
  },
  countdown(finalGo = false) {
    tone(finalGo ? 880 : 440, finalGo ? 0.28 : 0.12, 'triangle', 0.14)
    if (finalGo) void triggerHaptic('impactHeavy')
  },
  introCountdownTick(secondsLeft: number) {
    const freqMap: Record<number, number> = {
      5: 392.0,
      4: 440.0,
      3: 523.25,
      2: 587.33,
      1: 659.25,
    }
    if (secondsLeft <= 0) {
      tone(523.25, 0.09, 'triangle', 0.11, 0)
      tone(659.25, 0.11, 'triangle', 0.12, 0.05)
      tone(783.99, 0.14, 'triangle', 0.13, 0.1)
      tone(1046.5, 0.24, 'sine', 0.14, 0.15)
      void triggerHaptic('impactHeavy')
      return
    }
    const freq = freqMap[secondsLeft] ?? 440
    tone(freq, 0.12, 'triangle', 0.1, 0)
    tone(freq * 1.5, 0.08, 'sine', 0.05, 0.02)
    void triggerHaptic(secondsLeft <= 2 ? 'impactLight' : 'selection')
  },
  victory() {
    const notes = [523.25, 659.25, 783.99, 1046.5]
    notes.forEach((n, idx) => tone(n, 0.22, 'triangle', 0.14, idx * 0.11))
    void triggerHaptic('success')
  },
  rewardClaim() {
    // Shimmering coin chime + upward celebratory triad
    tone(587.33, 0.09, 'triangle', 0.12, 0)
    tone(783.99, 0.1, 'triangle', 0.13, 0.06)
    tone(987.77, 0.12, 'sine', 0.13, 0.12)
    tone(1174.66, 0.16, 'sine', 0.14, 0.18)
    tone(1567.98, 0.28, 'sine', 0.11, 0.24)
    void triggerHaptic('success')
  },
  achievementUnlock() {
    // Heroic brass-like fanfare chord progression
    tone(392.0, 0.11, 'triangle', 0.12, 0)
    tone(523.25, 0.12, 'triangle', 0.13, 0.08)
    tone(659.25, 0.13, 'triangle', 0.14, 0.16)
    tone(783.99, 0.16, 'triangle', 0.15, 0.24)
    tone(1046.5, 0.34, 'sine', 0.16, 0.32)
    tone(1318.51, 0.34, 'sine', 0.1, 0.34)
    void triggerHaptic('success')
  },
  levelUpAnticipation() {
    sweepTone(210, 620, 0.52, 'sine', 0.08, 0)
    sweepTone(315, 930, 0.5, 'triangle', 0.04, 0.04)
    void triggerHaptic('selection')
  },
  levelUp() {
    // Stage 1: Cinematic sub-bass impact drop
    sweepTone(128, 46, 0.24, 'sine', 0.18, 0)
    // Stage 2: Heroic ascending major-9th fanfare with stereo-like detuned shimmer
    const fanfare = [440, 554.37, 659.25, 880, 1108.73, 1318.51]
    fanfare.forEach((freq, idx) => {
      const delay = idx * 0.065
      tone(freq, 0.22, 'triangle', 0.125, delay)
      tone(freq * 1.004, 0.24, 'sine', 0.06, delay + 0.01)
    })
    // Stage 3: High crystal chimes
    tone(1567.98, 0.28, 'sine', 0.08, 0.42)
    tone(2093.0, 0.34, 'sine', 0.07, 0.5)
    tone(2637.02, 0.4, 'sine', 0.055, 0.58)
    void triggerHaptic('impactHeavy')
    setTimeout(() => void triggerHaptic('success'), 360)
  },
  levelUpPop(step = 0) {
    const scale = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51]
    const freq = scale[Math.abs(step) % scale.length]
    tone(freq, 0.09, 'sine', 0.085, 0)
    tone(freq * 1.5, 0.12, 'triangle', 0.05, 0.03)
    void triggerHaptic('impactLight')
  },
  defeat() {
    tone(330, 0.18, 'sine', 0.1, 0)
    tone(277.18, 0.18, 'sine', 0.1, 0.15)
    tone(220, 0.32, 'sine', 0.1, 0.3)
    void triggerHaptic('warning')
  },
  crateAppear() {
    sweepTone(140, 480, 0.32, 'triangle', 0.1, 0)
    tone(523.25, 0.14, 'sine', 0.08, 0.08)
    tone(783.99, 0.18, 'sine', 0.09, 0.16)
    void triggerHaptic('impactMedium')
  },
  crateTick(progress = 0) {
    // Crisp CS-style roulette peg tick; pitches slightly lower as wheel slows down
    const pitch = 980 - Math.min(1, Math.max(0, progress)) * 280
    tone(pitch, 0.032, 'triangle', 0.08, 0)
    tone(pitch * 1.5, 0.02, 'sine', 0.035, 0)
    void triggerHaptic('selection')
  },
  crateReveal(rarity: 'common' | 'rare' | 'epic' | 'legendary' = 'common') {
    if (rarity === 'legendary') {
      sweepTone(120, 44, 0.25, 'sine', 0.2, 0)
      const notes = [440, 554.37, 659.25, 880, 1108.73, 1318.51, 1760]
      notes.forEach((f, idx) => {
        tone(f, 0.26, 'triangle', 0.13, idx * 0.055)
        tone(f * 1.005, 0.28, 'sine', 0.07, idx * 0.055 + 0.01)
      })
      void triggerHaptic('impactHeavy')
      setTimeout(() => void triggerHaptic('success'), 320)
      return
    }
    if (rarity === 'epic') {
      sweepTone(150, 58, 0.18, 'sine', 0.14, 0)
      ;[392, 493.88, 587.33, 783.99, 1174.66].forEach((f, idx) => {
        tone(f, 0.2, 'triangle', 0.12, idx * 0.06)
      })
      void triggerHaptic('impactHeavy')
      return
    }
    if (rarity === 'rare') {
      tone(523.25, 0.11, 'triangle', 0.12, 0)
      tone(659.25, 0.13, 'triangle', 0.13, 0.07)
      tone(1046.5, 0.26, 'sine', 0.13, 0.14)
      void triggerHaptic('success')
      return
    }
    tone(523.25, 0.1, 'triangle', 0.1, 0)
    tone(659.25, 0.18, 'sine', 0.11, 0.08)
    void triggerHaptic('success')
  },
  passiveLegend(passiveId?: string) {
    if (passiveId === 'tesouro_pirata') {
      sweepTone(110, 44, 0.22, 'sine', 0.2, 0)
      ;[523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0].forEach((f, idx) => {
        tone(f, 0.24, 'triangle', 0.13, 0.06 + idx * 0.055)
      })
      void triggerHaptic('impactHeavy')
      setTimeout(() => void triggerHaptic('success'), 340)
      return
    }
    if (passiveId === 'zeus' || passiveId === 'thor') {
      sweepTone(190, 52, 0.24, 'sawtooth', 0.11, 0)
      ;[523.25, 783.99, 1046.5, 1567.98].forEach((f, i) => tone(f, 0.18, 'triangle', 0.11, i * 0.05))
      void triggerHaptic('impactHeavy')
      return
    }
    if (passiveId === 'big_bang' || passiveId === 'entidade_quantica') {
      sweepTone(130, 920, 0.3, 'sine', 0.1, 0)
      ;[440, 659.25, 880, 1318.51, 1760].forEach((f, i) => tone(f, 0.24, 'triangle', 0.12, 0.08 + i * 0.05))
      void triggerHaptic('impactHeavy')
      return
    }
    if (passiveId === 'zero_absoluto' || passiveId === 'cronos') {
      ;[987.77, 1318.51, 1567.98, 2093].forEach((f, i) => tone(f, 0.22, 'sine', 0.095, i * 0.06))
      void triggerHaptic('impactMedium')
      return
    }
    if (passiveId === 'fenix_passiva' || passiveId === 'milagre') {
      ;[392, 523.25, 659.25, 987.77, 1318.51].forEach((f, i) => tone(f, 0.22, 'triangle', 0.11, i * 0.06))
      void triggerHaptic('success')
      return
    }
    ;[440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => tone(f, 0.2, 'triangle', 0.11, i * 0.055))
    void triggerHaptic('impactMedium')
  },
  pirateTreasureActivate() {
    // Swashbuckling sea-shanty brass fanfare + gold doubloon shimmer
    sweepTone(150, 52, 0.2, 'triangle', 0.14, 0)
    tone(293.66, 0.14, 'triangle', 0.13, 0.03)
    tone(369.99, 0.14, 'triangle', 0.13, 0.12)
    tone(440.0, 0.16, 'triangle', 0.14, 0.21)
    tone(587.33, 0.28, 'sine', 0.15, 0.31)
    tone(1174.66, 0.18, 'sine', 0.09, 0.38)
    tone(1479.98, 0.22, 'sine', 0.08, 0.44)
    void triggerHaptic('impactHeavy')
  },
  pirateTreasureStep(step = 1) {
    // Ascending coin clinks on 1/3 and 2/3
    const base = step >= 2 ? 987.77 : 783.99
    tone(base, 0.08, 'sine', 0.11, 0)
    tone(base * 1.5, 0.14, 'triangle', 0.11, 0.055)
    void triggerHaptic('impactLight')
  },
  pirateTreasureUnlocked() {
    // Massive chest lock pop + triumphant golden treasure cascade
    sweepTone(110, 44, 0.22, 'sine', 0.2, 0)
    const triad = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0]
    triad.forEach((f, idx) => {
      tone(f, 0.24, 'triangle', 0.13, 0.06 + idx * 0.055)
    })
    void triggerHaptic('impactHeavy')
    setTimeout(() => void triggerHaptic('success'), 340)
  },
  pirateTreasureFailed() {
    // Playful wooden creak + low thud
    tone(246.94, 0.15, 'triangle', 0.1, 0)
    tone(196.0, 0.26, 'sine', 0.1, 0.12)
    void triggerHaptic('warning')
  },
  doubleChoiceActivate() {
    // Twin harmonic prism lock + stereo split chime
    tone(523.25, 0.09, 'triangle', 0.11, 0)
    tone(659.25, 0.1, 'triangle', 0.11, 0.05)
    tone(783.99, 0.12, 'sine', 0.13, 0.1)
    tone(1046.5, 0.22, 'sine', 0.12, 0.16)
    void triggerHaptic('impactMedium')
  },
  doubleChoicePick(step = 1) {
    if (step >= 2) {
      tone(783.99, 0.08, 'triangle', 0.12, 0)
      tone(1174.66, 0.16, 'sine', 0.13, 0.05)
      void triggerHaptic('impactMedium')
      return
    }
    tone(659.25, 0.08, 'triangle', 0.11, 0)
    tone(880, 0.11, 'sine', 0.1, 0.045)
    void triggerHaptic('selection')
  },
  timeBombActivate() {
    // Mechanical arming pulse + urgent double tick-tock
    sweepTone(140, 56, 0.18, 'triangle', 0.13, 0)
    tone(880, 0.05, 'square', 0.07, 0.08)
    tone(660, 0.05, 'square', 0.07, 0.22)
    tone(987.77, 0.09, 'triangle', 0.11, 0.34)
    void triggerHaptic('impactHeavy')
  },
  timeBombTick(step = 1) {
    const base = step >= 2 ? 1046.5 : 830.61
    tone(base, 0.06, 'square', 0.07, 0)
    tone(base * 1.25, 0.12, 'triangle', 0.11, 0.06)
    void triggerHaptic('impactLight')
  },
  timeBombDetonate() {
    // Deep cinematic sub-bass boom + triumphant +300 explosion fanfare
    sweepTone(190, 38, 0.34, 'sine', 0.22, 0)
    sweepTone(260, 62, 0.24, 'sawtooth', 0.08, 0)
    ;[523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, idx) => {
      tone(f, 0.24, 'triangle', 0.13, 0.08 + idx * 0.055)
    })
    void triggerHaptic('impactHeavy')
    setTimeout(() => void triggerHaptic('success'), 320)
  },
  timeBombFailed() {
    // Defused hiss-down
    sweepTone(380, 110, 0.28, 'triangle', 0.1, 0)
    void triggerHaptic('warning')
  },
  rewardAnticipation(isEpic = false) {
    // Vault lock unlatch + rising crystalline anticipation riser
    sweepTone(185, 540, 0.42, 'triangle', 0.08, 0)
    tone(523.25, 0.09, 'sine', 0.08, 0.05)
    tone(659.25, 0.09, 'sine', 0.08, 0.15)
    tone(783.99, 0.11, 'sine', 0.09, 0.25)
    tone(isEpic ? 987.77 : 880, 0.15, 'triangle', 0.09, 0.35)
    void triggerHaptic('impactLight')
  },
  rewardBurst(opts?: { isEpic?: boolean; hasCoins?: boolean; hasXp?: boolean }) {
    const isEpic = Boolean(opts?.isEpic)
    const hasCoins = Boolean(opts?.hasCoins)
    // Punchy chest-burst sub-drop + celebratory major-9 fanfare + golden coin chimes
    sweepTone(155, 42, 0.28, 'sine', 0.19, 0)
    const fanfare = isEpic
      ? [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98, 2093.0]
      : [523.25, 659.25, 783.99, 1046.5, 1318.51]
    fanfare.forEach((freq, idx) => {
      tone(freq, idx === fanfare.length - 1 ? 0.32 : 0.18, 'triangle', 0.12, 0.03 + idx * 0.052)
    })
    if (hasCoins) {
      tone(1760.0, 0.1, 'sine', 0.065, 0.18)
      tone(2093.0, 0.12, 'sine', 0.065, 0.24)
      tone(2637.02, 0.18, 'sine', 0.055, 0.31)
    }
    void triggerHaptic('impactHeavy')
    setTimeout(() => void triggerHaptic('success'), 240)
  },
  achievementFanfare(count = 1) {
    // Majestic trophy spotlight chord + sparkling crystalline cascade
    sweepTone(132, 52, 0.26, 'triangle', 0.15, 0)
    const notes = [392.0, 523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98]
    notes.forEach((freq, idx) => {
      tone(freq, idx >= 5 ? 0.34 : 0.2, 'triangle', 0.115, 0.02 + idx * 0.055)
    })
    if (count > 1) {
      tone(1760.0, 0.16, 'sine', 0.06, 0.38)
      tone(1975.53, 0.16, 'sine', 0.06, 0.44)
      tone(2093.0, 0.26, 'sine', 0.07, 0.5)
    }
    void triggerHaptic('impactHeavy')
    setTimeout(() => void triggerHaptic('success'), 280)
  },
  celebrationPop(combo = 1) {
    // Interactive firework / coin-pop chime in bright ascending pentatonic scale
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51]
    const base = scale[(Math.max(1, combo) - 1) % scale.length]
    sweepTone(260, 88, 0.085, 'sine', 0.07, 0)
    tone(base, 0.14, 'triangle', 0.1, 0.01)
    tone(base * 1.5, 0.16, 'sine', 0.06, 0.045)
    void triggerHaptic('impactLight')
  },
}
