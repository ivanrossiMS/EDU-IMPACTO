'use client'

import { triggerHaptic } from '@/lib/utils/haptics'
import { isPlayMuted } from '@/lib/impacto-play/soundEffects'
import type { SnakePowerId, SnakeSkillComboId } from './types'

let snakeAudioCtx: AudioContext | null = null

function getAudio(): AudioContext | null {
  if (typeof window === 'undefined' || isPlayMuted()) return null
  try {
    if (!snakeAudioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (Ctx) snakeAudioCtx = new Ctx()
    }
    if (snakeAudioCtx && snakeAudioCtx.state === 'suspended') {
      void snakeAudioCtx.resume().catch(() => {})
    }
    return snakeAudioCtx
  } catch {
    return null
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'triangle', gainPeak = 0.1, delay = 0) {
  const ac = getAudio()
  if (!ac) return
  try {
    const t0 = ac.currentTime + delay
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = type
    o.frequency.setValueAtTime(Math.max(20, freq), t0)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g)
    g.connect(ac.destination)
    o.start(t0)
    o.stop(t0 + dur + 0.02)
  } catch {}
}

function sweep(f1: number, f2: number, dur: number, type: OscillatorType = 'sine', gainPeak = 0.12, delay = 0) {
  const ac = getAudio()
  if (!ac) return
  try {
    const t0 = ac.currentTime + delay
    const o = ac.createOscillator()
    const g = ac.createGain()
    o.type = type
    o.frequency.setValueAtTime(Math.max(20, f1), t0)
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(gainPeak, t0 + Math.min(0.04, dur * 0.25))
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g)
    g.connect(ac.destination)
    o.start(t0)
    o.stop(t0 + dur + 0.02)
  } catch {}
}

export const snakeSfx = {
  eatOrb(isLoot = false) {
    tone(isLoot ? 680 : 520, isLoot ? 0.07 : 0.04, 'sine', isLoot ? 0.06 : 0.03)
    if (isLoot) void triggerHaptic('selection')
  },
  eatGem() {
    tone(587.33, 0.08, 'triangle', 0.1, 0)
    tone(880, 0.16, 'sine', 0.11, 0.06)
    void triggerHaptic('impactLight')
  },
  eatMegaCore() {
    tone(523.25, 0.09, 'triangle', 0.12, 0)
    tone(783.99, 0.12, 'triangle', 0.13, 0.06)
    tone(1046.5, 0.22, 'sine', 0.14, 0.13)
    void triggerHaptic('impactHeavy')
  },
  boostPad() {
    sweep(320, 980, 0.18, 'triangle', 0.1, 0)
    void triggerHaptic('impactLight')
  },
  wormhole() {
    sweep(1050, 220, 0.18, 'sine', 0.11, 0)
    sweep(220, 1250, 0.2, 'triangle', 0.11, 0.12)
    void triggerHaptic('impactMedium')
  },
  kill(isRegicide = false) {
    sweep(190, 58, 0.18, 'sine', 0.16, 0)
    tone(523.25, 0.1, 'triangle', 0.12, 0.04)
    tone(783.99, 0.18, 'triangle', 0.13, 0.1)
    if (isRegicide) tone(1174.66, 0.26, 'sine', 0.14, 0.16)
    void triggerHaptic('impactHeavy')
  },
  power(id: SnakePowerId) {
    switch (id) {
      case 'shield':
        tone(523, 0.1, 'triangle', 0.11, 0)
        tone(784, 0.16, 'sine', 0.13, 0.06)
        tone(1046, 0.24, 'sine', 0.1, 0.12)
        void triggerHaptic('impactMedium')
        break
      case 'magnet':
        sweep(220, 880, 0.34, 'sine', 0.12, 0)
        tone(660, 0.18, 'triangle', 0.09, 0.14)
        void triggerHaptic('impactLight')
        break
      case 'ghost':
        sweep(620, 310, 0.35, 'sine', 0.1, 0)
        tone(932, 0.22, 'sine', 0.07, 0.1)
        void triggerHaptic('selection')
        break
      case 'turbo':
        sweep(180, 1100, 0.32, 'sawtooth', 0.08, 0)
        tone(880, 0.2, 'triangle', 0.1, 0.16)
        void triggerHaptic('impactMedium')
        break
      case 'freeze':
        tone(1200, 0.08, 'sine', 0.09, 0)
        tone(1568, 0.11, 'sine', 0.09, 0.05)
        tone(2093, 0.24, 'triangle', 0.09, 0.1)
        void triggerHaptic('impactHeavy')
        break
      case 'second_chance':
        tone(196, 0.1, 'sine', 0.15, 0)
        tone(196, 0.12, 'sine', 0.15, 0.14)
        tone(587, 0.26, 'triangle', 0.12, 0.26)
        void triggerHaptic('success')
        break
      case 'teleport':
        sweep(1200, 180, 0.2, 'sine', 0.11, 0)
        sweep(200, 1400, 0.24, 'triangle', 0.11, 0.14)
        void triggerHaptic('impactMedium')
        break
      case 'split':
        tone(660, 0.08, 'square', 0.05, 0)
        tone(990, 0.08, 'square', 0.05, 0.06)
        tone(1320, 0.18, 'triangle', 0.09, 0.12)
        void triggerHaptic('impactLight')
        break
      case 'hurricane':
        sweep(110, 740, 0.34, 'sawtooth', 0.08, 0)
        sweep(620, 160, 0.45, 'triangle', 0.1, 0.18)
        tone(880, 0.14, 'sine', 0.07, 0.08)
        void triggerHaptic('impactHeavy')
        break
      case 'phoenix':
        sweep(110, 45, 0.24, 'sine', 0.16, 0)
        ;[440, 554, 659, 880, 1174].forEach((f, i) => tone(f, 0.22, 'triangle', 0.11, i * 0.055))
        void triggerHaptic('impactHeavy')
        break
      case 'dominance':
        sweep(120, 50, 0.22, 'sine', 0.16, 0)
        ;[523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone(f, 0.26, 'triangle', 0.12, i * 0.05))
        void triggerHaptic('success')
        break
      case 'lightning_dash':
        sweep(260, 1780, 0.14, 'sawtooth', 0.1, 0)
        sweep(1420, 440, 0.11, 'square', 0.06, 0.06)
        tone(1568, 0.16, 'triangle', 0.11, 0.09)
        void triggerHaptic('impactHeavy')
        break
      case 'bomb_trail':
        sweep(260, 95, 0.2, 'sawtooth', 0.11, 0)
        tone(440, 0.12, 'square', 0.06, 0.09)
        void triggerHaptic('impactMedium')
        break
      case 'vampire_bite':
        sweep(520, 165, 0.32, 'sawtooth', 0.08, 0)
        tone(220, 0.24, 'triangle', 0.12, 0)
        tone(311.13, 0.22, 'triangle', 0.1, 0.06)
        tone(659.25, 0.16, 'sine', 0.09, 0.12)
        void triggerHaptic('impactMedium')
        break
      case 'prism_wall':
        tone(880, 0.09, 'sine', 0.09, 0)
        tone(1318, 0.14, 'triangle', 0.1, 0.06)
        tone(1760, 0.22, 'sine', 0.09, 0.12)
        void triggerHaptic('impactLight')
        break
      case 'black_hole':
        sweep(280, 55, 0.42, 'sine', 0.15, 0)
        sweep(90, 320, 0.3, 'triangle', 0.09, 0.14)
        void triggerHaptic('impactHeavy')
        break
      case 'chrono_field':
        tone(987, 0.09, 'sine', 0.09, 0)
        sweep(880, 340, 0.34, 'triangle', 0.1, 0.06)
        void triggerHaptic('impactMedium')
        break
      case 'midas_touch':
        sweep(240, 520, 0.24, 'sine', 0.14, 0)
        ;[587.33, 739.99, 880, 1174.66, 1479.98, 1760].forEach((f, i) =>
          tone(f, 0.22, i % 2 === 0 ? 'triangle' : 'sine', 0.11, i * 0.042)
        )
        void triggerHaptic('success')
        break
      case 'stealth_cloak':
        sweep(740, 260, 0.26, 'sine', 0.08, 0)
        tone(523, 0.18, 'sine', 0.06, 0.1)
        void triggerHaptic('selection')
        break
      case 'reverse_polarity':
        sweep(960, 180, 0.24, 'sawtooth', 0.09, 0)
        sweep(220, 1080, 0.26, 'triangle', 0.11, 0.08)
        tone(783.99, 0.18, 'sine', 0.09, 0.16)
        void triggerHaptic('impactHeavy')
        break
    }
  },
  comboMaster(comboId: SnakeSkillComboId) {
    switch (comboId) {
      case 'double_impact':
        sweep(220, 68, 0.18, 'sine', 0.16, 0)
        ;[523.25, 659.25, 1046.5].forEach((f, i) => tone(f, 0.18, 'triangle', 0.12, i * 0.045))
        void triggerHaptic('impactHeavy')
        break
      case 'king_slayer':
        sweep(180, 52, 0.22, 'sine', 0.17, 0)
        ;[587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) =>
          tone(f, 0.24, 'triangle', 0.12, i * 0.048)
        )
        void triggerHaptic('success')
        break
      case 'perfect_dodge':
        sweep(480, 1480, 0.16, 'sine', 0.1, 0)
        tone(1174.66, 0.14, 'triangle', 0.1, 0.06)
        tone(1567.98, 0.2, 'sine', 0.1, 0.12)
        void triggerHaptic('impactLight')
        break
      case 'portal_master':
        sweep(1100, 260, 0.16, 'sine', 0.1, 0)
        sweep(260, 1320, 0.22, 'triangle', 0.11, 0.08)
        tone(1567.98, 0.2, 'sine', 0.09, 0.18)
        void triggerHaptic('impactMedium')
        break
      case 'big_brain':
        ;[440, 554.37, 659.25, 880, 1318.51].forEach((f, i) =>
          tone(f, 0.2, i % 2 === 0 ? 'triangle' : 'sine', 0.11, i * 0.04)
        )
        void triggerHaptic('success')
        break
      case 'team_legend':
        ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.22, 'sine', 0.11, i * 0.05))
        void triggerHaptic('success')
        break
      case 'titan_hunter':
        sweep(140, 44, 0.28, 'sine', 0.18, 0)
        ;[392, 493.88, 587.33, 783.99, 1174.66].forEach((f, i) =>
          tone(f, 0.26, 'triangle', 0.12, 0.04 + i * 0.05)
        )
        void triggerHaptic('impactHeavy')
        break
    }
  },
  shellOpen() {
    sweep(340, 720, 0.24, 'sine', 0.08, 0)
    tone(880, 0.16, 'triangle', 0.07, 0.12)
  },
  shellPearl() {
    ;[783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => tone(f, 0.2, 'sine', 0.1, i * 0.042))
    void triggerHaptic('success')
  },
  shellSnap() {
    sweep(280, 72, 0.2, 'sawtooth', 0.12, 0)
    void triggerHaptic('impactHeavy')
  },
  abductorDrop() {
    sweep(680, 260, 0.22, 'sine', 0.09, 0)
    ;[523.25, 659.25, 880].forEach((f, i) => tone(f, 0.16, 'triangle', 0.09, 0.1 + i * 0.045))
    void triggerHaptic('impactLight')
  },
  bumperBounce() {
    sweep(260, 740, 0.14, 'triangle', 0.12, 0)
    tone(980, 0.08, 'sine', 0.08, 0.04)
    void triggerHaptic('impactMedium')
  },
  vaultHit() {
    sweep(210, 95, 0.12, 'sawtooth', 0.09, 0)
    tone(660, 0.08, 'triangle', 0.08, 0.02)
    void triggerHaptic('impactLight')
  },
  vaultBreak() {
    sweep(160, 48, 0.26, 'sine', 0.16, 0)
    ;[523, 659, 784, 1046, 1568].forEach((f, i) => tone(f, 0.22, 'triangle', 0.11, i * 0.045))
    void triggerHaptic('success')
  },
  bombDetonate() {
    sweep(240, 52, 0.28, 'sawtooth', 0.14, 0)
    void triggerHaptic('impactHeavy')
  },
  nearMiss() {
    tone(987.77, 0.07, 'sine', 0.07, 0)
    tone(1318.51, 0.11, 'triangle', 0.08, 0.045)
    void triggerHaptic('selection')
  },
  weatherShift() {
    sweep(220, 660, 0.3, 'sine', 0.1, 0)
    tone(880, 0.22, 'triangle', 0.09, 0.18)
    void triggerHaptic('impactMedium')
  },
  pinataSpawn() {
    ;[587, 740, 880, 1174].forEach((f, i) => tone(f, 0.16, 'triangle', 0.09, i * 0.05))
    void triggerHaptic('impactLight')
  },
  pinataBump(heavy: boolean, hpRatio: number) {
    sweep(heavy ? 195 : 155, 56, 0.14, 'triangle', heavy ? 0.16 : 0.12, 0)
    const chimeBase = 840 + (1 - Math.max(0, Math.min(1, hpRatio))) * 360
    tone(chimeBase, 0.1, 'sine', 0.1, 0.02)
    if (heavy) {
      tone(chimeBase * 1.4, 0.12, 'triangle', 0.085, 0.055)
    }
    void triggerHaptic(heavy ? 'impactHeavy' : 'impactMedium')
  },
  pinataBreak() {
    sweep(190, 44, 0.28, 'sine', 0.18, 0)
    ;[587, 740, 880, 1175, 1480].forEach((f, i) => tone(f, 0.24, 'triangle', 0.12, i * 0.045))
    void triggerHaptic('success')
  },
  bossTelegraph(kind: 'siphon' | 'seismic_pulse' | 'meteor_dash' | 'prism_shell' | 'pinata_mines' | 'thunder_vortex') {
    if (kind === 'siphon') {
      sweep(280, 620, 0.28, 'sine', 0.09, 0)
      tone(740, 0.14, 'triangle', 0.07, 0.14)
    } else if (kind === 'seismic_pulse') {
      sweep(180, 460, 0.26, 'sawtooth', 0.08, 0)
      tone(660, 0.12, 'square', 0.05, 0.16)
    } else if (kind === 'meteor_dash') {
      sweep(340, 920, 0.22, 'triangle', 0.09, 0)
    } else if (kind === 'prism_shell') {
      tone(784, 0.12, 'sine', 0.08, 0)
      tone(1174, 0.16, 'triangle', 0.08, 0.07)
    } else if (kind === 'thunder_vortex') {
      sweep(620, 1280, 0.22, 'sawtooth', 0.075, 0)
      tone(1046, 0.12, 'triangle', 0.08, 0.1)
    } else {
      tone(520, 0.09, 'triangle', 0.075, 0)
      tone(640, 0.09, 'triangle', 0.075, 0.08)
    }
    void triggerHaptic('impactLight')
  },
  bossThunderStrike() {
    sweep(940, 92, 0.26, 'sawtooth', 0.14, 0)
    tone(1480, 0.09, 'square', 0.065, 0.02)
    void triggerHaptic('impactHeavy')
  },
  bossEvolve() {
    ;[330, 440, 554.37, 659.25, 880, 1108.73].forEach((f, i) =>
      tone(f, 0.22, i % 2 === 0 ? 'sawtooth' : 'triangle', 0.09, i * 0.04)
    )
    void triggerHaptic('impactHeavy')
  },
  bossSiphonPulse() {
    sweep(540, 320, 0.14, 'sine', 0.06, 0)
  },
  lightningWhipZap() {
    sweep(1680, 520, 0.11, 'sawtooth', 0.095, 0)
    tone(1975.53, 0.09, 'triangle', 0.09, 0.025)
    void triggerHaptic('impactMedium')
  },
  bossSeismicBoom() {
    sweep(165, 38, 0.34, 'sawtooth', 0.16, 0)
    tone(110, 0.26, 'triangle', 0.14, 0.02)
    void triggerHaptic('impactHeavy')
  },
  bossMeteorDash() {
    sweep(220, 980, 0.22, 'triangle', 0.11, 0)
    sweep(980, 420, 0.24, 'sine', 0.08, 0.12)
    void triggerHaptic('impactMedium')
  },
  bossShellBreak() {
    sweep(420, 1240, 0.16, 'triangle', 0.13, 0)
    ;[880, 1174.66, 1567.98, 2093].forEach((f, i) => tone(f, 0.18, 'triangle', 0.1, i * 0.032))
    void triggerHaptic('success')
  },
  bossPhaseShift(phase: 2 | 3) {
    const notes = phase === 3 ? [440, 554.37, 659.25, 880, 1108.73] : [392, 493.88, 587.33, 783.99]
    notes.forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.045))
    void triggerHaptic('impactMedium')
  },
  heartEat() {
    tone(440, 0.09, 'sine', 0.11, 0)
    tone(659.25, 0.13, 'triangle', 0.12, 0.05)
    tone(880, 0.2, 'sine', 0.12, 0.11)
    void triggerHaptic('impactHeavy')
  },
  overheat() {
    sweep(480, 140, 0.25, 'sawtooth', 0.07, 0)
    void triggerHaptic('warning')
  },
  death() {
    sweep(280, 65, 0.36, 'sawtooth', 0.12, 0)
    void triggerHaptic('error')
  },
  die() {
    this.death()
  },
  shieldBlock() {
    tone(660, 0.1, 'triangle', 0.11, 0)
    tone(990, 0.16, 'sine', 0.12, 0.05)
    void triggerHaptic('impactMedium')
  },
  phoenixRevive() {
    // Deep thermal explosion sub-bass + fiery crackle + triumphant rebirth chord
    sweep(190, 36, 0.4, 'sine', 0.2, 0)
    sweep(340, 68, 0.28, 'sawtooth', 0.1, 0)
    ;[523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
      tone(f, 0.26, i < 3 ? 'triangle' : 'sine', 0.12, 0.06 + i * 0.048)
    })
    void triggerHaptic('impactHeavy')
  },
  mineHit() {
    sweep(340, 90, 0.22, 'sawtooth', 0.11, 0)
    void triggerHaptic('warning')
  },
  wallBump() {
    sweep(165, 68, 0.14, 'triangle', 0.14, 0)
    tone(230, 0.08, 'sine', 0.07, 0.025)
    void triggerHaptic('impactMedium')
  },
  countdownWarmup() {
    sweep(130, 310, 0.42, 'sine', 0.055, 0)
    tone(261.63, 0.25, 'triangle', 0.05, 0.08)
  },
  countdownBeat(step: number) {
    const freqMap: Record<number, [number, number]> = {
      5: [349.23, 523.25],
      4: [392.0, 587.33],
      3: [440.0, 659.25],
      2: [523.25, 783.99],
      1: [587.33, 880.0],
    }
    const [baseFreq, shimmerFreq] = freqMap[step] || [440, 659.25]
    const subStart = 145 + Math.max(0, 5 - step) * 18
    sweep(subStart, subStart * 0.5, 0.2, 'sine', 0.13, 0)
    tone(baseFreq, 0.16, 'triangle', 0.11, 0)
    tone(shimmerFreq, 0.2, 'sine', 0.085, 0.03)
    void triggerHaptic(step <= 2 ? 'impactMedium' : step <= 3 ? 'impactLight' : 'selection')
  },
  countdownGo() {
    sweep(170, 52, 0.28, 'sine', 0.16, 0)
    ;[523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => {
      tone(f, 0.26, i < 3 ? 'triangle' : 'sine', 0.12, i * 0.042)
    })
    void triggerHaptic('impactHeavy')
  },
  matchFinish(isWinner = false, isPodium = false) {
    if (isWinner) {
      ;[523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((f, i) =>
        tone(f, 0.28, 'triangle', 0.12, i * 0.065)
      )
      void triggerHaptic('success')
    } else if (isPodium) {
      ;[440, 554.37, 659.25, 880, 1108.73].forEach((f, i) =>
        tone(f, 0.24, 'triangle', 0.11, i * 0.07)
      )
      void triggerHaptic('impactMedium')
    } else {
      ;[392, 493.88, 587.33, 783.99].forEach((f, i) =>
        tone(f, 0.22, 'sine', 0.1, i * 0.075)
      )
      void triggerHaptic('impactLight')
    }
  },
  trainHorn() {
    tone(311.13, 0.28, 'sawtooth', 0.055, 0)
    tone(466.16, 0.34, 'triangle', 0.07, 0.02)
    sweep(466.16, 392, 0.28, 'triangle', 0.06, 0.22)
    void triggerHaptic('impactLight')
  },
  volcanoWarn() {
    sweep(95, 58, 0.32, 'sawtooth', 0.075, 0)
    tone(140, 0.22, 'triangle', 0.06, 0.08)
  },
  volcanoErupt() {
    sweep(160, 42, 0.45, 'sawtooth', 0.14, 0)
    sweep(280, 720, 0.24, 'triangle', 0.08, 0.04)
    void triggerHaptic('impactHeavy')
  },
  cosmicKeyPickup() {
    ;[659.25, 880, 1174.66, 1567.98].forEach((f, i) => tone(f, 0.18, 'sine', 0.09, i * 0.04))
    void triggerHaptic('impactMedium')
  },
  chamberOpen() {
    sweep(220, 880, 0.28, 'triangle', 0.11, 0)
    ;[523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) =>
      tone(f, 0.32, 'triangle', 0.11, 0.08 + i * 0.045)
    )
    void triggerHaptic('success')
  },
  butterflyCatch() {
    ;[1046.5, 1318.51, 1567.98, 2093].forEach((f, i) => tone(f, 0.12, 'sine', 0.08, i * 0.028))
    void triggerHaptic('impactLight')
  },
  ufoSpawn() {
    sweep(320, 780, 0.22, 'sine', 0.08, 0)
    sweep(780, 420, 0.24, 'sine', 0.07, 0.18)
    sweep(420, 920, 0.26, 'triangle', 0.08, 0.36)
    void triggerHaptic('impactMedium')
  },
  ufoHit() {
    sweep(680, 240, 0.14, 'sawtooth', 0.09, 0)
    void triggerHaptic('impactLight')
  },
  ufoDown() {
    sweep(820, 75, 0.38, 'sawtooth', 0.14, 0)
    ;[523.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.2, 'triangle', 0.1, 0.12 + i * 0.05))
    void triggerHaptic('impactHeavy')
  },
  meteorFall() {
    sweep(980, 240, 0.32, 'sine', 0.075, 0)
  },
  meteorImpact() {
    sweep(150, 38, 0.36, 'sawtooth', 0.15, 0)
    tone(95, 0.24, 'triangle', 0.12, 0.02)
    void triggerHaptic('impactHeavy')
  },
}
