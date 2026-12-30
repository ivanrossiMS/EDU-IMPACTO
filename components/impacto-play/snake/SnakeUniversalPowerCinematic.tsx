'use client'

import React from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import type { SnakePowerId } from '@/lib/impacto-play/snake/types'

export type SnakeUniversalCinematicPowerId = Exclude<SnakePowerId, 'midas_touch' | 'lightning_dash'>

export interface SnakeUniversalPowerCinematicState {
  id: string
  powerId: SnakeUniversalCinematicPowerId
  variant?: 'activate' | 'revive'
  keptMass?: number
  massPct?: number
}

interface SnakeUniversalPowerCinematicProps {
  cinematic: SnakeUniversalPowerCinematicState | null
}

type BackdropKind =
  | 'hex_grid'
  | 'vortex_pull'
  | 'spectral_mist'
  | 'mach_lines'
  | 'cryo_frost'
  | 'ecg_pulse'
  | 'warp_tunnel'
  | 'holo_scan'
  | 'cyclone_spin'
  | 'solar_blaze'
  | 'royal_rays'
  | 'hazard_blast'
  | 'crimson_beams'
  | 'prism_refract'
  | 'gravity_well'
  | 'chrono_dial'
  | 'ninja_slash'
  | 'polarity_repel'

type BurstMotion = 'explode' | 'implode' | 'spiral' | 'slash'

interface PowerCinematicSpec {
  kicker: string
  title: string
  tags: [string, string, string]
  primary: string
  secondary: string
  accent: string
  bgStart: string
  bgMid: string
  bgEnd: string
  emojis: [string, string, string, string]
  backdrop: BackdropKind
  burst: BurstMotion
  durationSec: number
}

const POWER_SPECS: Record<SnakeUniversalCinematicPowerId, PowerCinematicSpec> = {
  shield: {
    kicker: 'BARREIRA QUÂNTICA ATIVA',
    title: 'ESCUDO QUANTUM!',
    tags: ['🛡️ Bloqueia Colisão', '💣 Destrói Minas', '💥 Repele Rivais'],
    primary: '#22d3ee',
    secondary: '#3b82f6',
    accent: '#e0f2fe',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(8,51,68,0.9)',
    bgEnd: 'rgba(23,37,84,0.94)',
    emojis: ['🛡️', '🔷', '✨', '⚡'],
    backdrop: 'hex_grid',
    burst: 'explode',
    durationSec: 1.75,
  },
  magnet: {
    kicker: 'CAMPO MAGNÉTICO DE ALTA TRAÇÃO',
    title: 'MAGNETISMO TOTAL!',
    tags: ['🧲 Puxa Orbes', '💎 Atrai Gemas', '🌀 Espiral na Boca'],
    primary: '#a78bfa',
    secondary: '#e879f9',
    accent: '#f5d0fe',
    bgStart: 'rgba(15,23,42,0.94)',
    bgMid: 'rgba(76,29,149,0.9)',
    bgEnd: 'rgba(112,26,117,0.94)',
    emojis: ['🧲', '🟣', '✨', '💎'],
    backdrop: 'vortex_pull',
    burst: 'implode',
    durationSec: 1.75,
  },
  ghost: {
    kicker: 'DESLOCAMENTO ESPECTRAL',
    title: 'FORMA FANTASMA!',
    tags: ['👻 Etéreo 100%', '💨 Atravessa Rivais', '🛡️ Zero Colisão'],
    primary: '#818cf8',
    secondary: '#34d399',
    accent: '#e0e7ff',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(49,46,129,0.88)',
    bgEnd: 'rgba(6,78,59,0.9)',
    emojis: ['👻', '💨', '✨', '🌀'],
    backdrop: 'spectral_mist',
    burst: 'explode',
    durationSec: 1.75,
  },
  turbo: {
    kicker: 'PROPULSORES MACH-10 LIBERADOS',
    title: 'HIPER TURBO!',
    tags: ['🚀 Velocidade Sônica', '⚡ Energia Infinita', '🔥 Sem Cooldown'],
    primary: '#38bdf8',
    secondary: '#f472b6',
    accent: '#fef08a',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(12,74,110,0.9)',
    bgEnd: 'rgba(131,24,67,0.92)',
    emojis: ['🚀', '⚡', '💨', '🔥'],
    backdrop: 'mach_lines',
    burst: 'explode',
    durationSec: 1.7,
  },
  freeze: {
    kicker: 'TEMPESTADE CRIÔGENA SUB-ZERO',
    title: 'ZERO ABSOLUTO!',
    tags: ['❄️ Congela Rivais', '🧊 -50% Velocidade', '💎 Zona Glacial'],
    primary: '#7dd3fc',
    secondary: '#0ea5e9',
    accent: '#f0f9ff',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(7,89,133,0.9)',
    bgEnd: 'rgba(30,58,138,0.94)',
    emojis: ['❄️', '🧊', '💎', '✨'],
    backdrop: 'cryo_frost',
    burst: 'explode',
    durationSec: 1.8,
  },
  second_chance: {
    kicker: 'PROTOCOLO IMORTAL ARMADO',
    title: 'SEGUNDA CHANCE!',
    tags: ['❤️ Ressurreição Armada', '✨ 75% Massa Salva', '🛡️ Zona Segura'],
    primary: '#fb7185',
    secondary: '#f43f5e',
    accent: '#ffe4e6',
    bgStart: 'rgba(15,23,42,0.94)',
    bgMid: 'rgba(136,19,55,0.9)',
    bgEnd: 'rgba(88,28,135,0.92)',
    emojis: ['❤️', '💖', '✨', '🛡️'],
    backdrop: 'ecg_pulse',
    burst: 'explode',
    durationSec: 1.75,
  },
  teleport: {
    kicker: 'DOBRA QUÂNTICA NO ESPAÇO-TEMPO',
    title: 'TELETRANSPORTE!',
    tags: ['🌀 Salto Instantâneo', '🛡️ 2s Invencível', '📍 Setor Seguro'],
    primary: '#e879f9',
    secondary: '#22d3ee',
    accent: '#fae8ff',
    bgStart: 'rgba(2,6,23,0.95)',
    bgMid: 'rgba(112,26,117,0.9)',
    bgEnd: 'rgba(21,94,117,0.92)',
    emojis: ['🌀', '✨', '💫', '⚡'],
    backdrop: 'warp_tunnel',
    burst: 'spiral',
    durationSec: 1.65,
  },
  split: {
    kicker: 'DUPLICAÇÃO HOLOGRÁFICA TÁTICA',
    title: 'DIVISÃO HOLOGRÁFICA!',
    tags: ['🐍 Clone em Flanco', '🎭 Confunde Rivais', '✨ Projeção 10s'],
    primary: '#34d399',
    secondary: '#22d3ee',
    accent: '#d1fae5',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(6,78,59,0.9)',
    bgEnd: 'rgba(14,116,144,0.92)',
    emojis: ['🐍', '💠', '✨', '⚡'],
    backdrop: 'holo_scan',
    burst: 'explode',
    durationSec: 1.75,
  },
  hurricane: {
    kicker: 'VENTO CENTRÍFUGO DE EXPULSÃO',
    title: 'FURACÃO EXPULSOR!',
    tags: ['🌪️ Repele Inimigos', '💨 Ondas de Vento', '🌀 Expulsão Total'],
    primary: '#38bdf8',
    secondary: '#a78bfa',
    accent: '#e0f2fe',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(12,74,110,0.9)',
    bgEnd: 'rgba(76,29,149,0.92)',
    emojis: ['🌪️', '💨', '⚡', '💠'],
    backdrop: 'cyclone_spin',
    burst: 'explode',
    durationSec: 1.8,
  },
  phoenix: {
    kicker: 'CHAMAS IMORTAIS DESPERTADAS',
    title: 'ASAS DA FÊNIX!',
    tags: ['🔥 Renascimento Armado', '💥 Explosão Solar', '👑 65% Massa Salva'],
    primary: '#fb923c',
    secondary: '#facc15',
    accent: '#fef08a',
    bgStart: 'rgba(15,23,42,0.94)',
    bgMid: 'rgba(124,45,18,0.9)',
    bgEnd: 'rgba(136,19,55,0.92)',
    emojis: ['🔥', '✨', '💥', '🌟'],
    backdrop: 'solar_blaze',
    burst: 'explode',
    durationSec: 1.8,
  },
  dominance: {
    kicker: 'SUPREMACIA ABSOLUTA DA ARENA',
    title: 'DOMINÂNCIA REAL!',
    tags: ['👑 Invencível 10s', '🧲 Imã Imperial', '📈 Crescimento Contínuo'],
    primary: '#facc15',
    secondary: '#f97316',
    accent: '#fef9c3',
    bgStart: 'rgba(15,23,42,0.94)',
    bgMid: 'rgba(120,53,15,0.9)',
    bgEnd: 'rgba(154,52,18,0.92)',
    emojis: ['👑', '✨', '🌟', '🔥'],
    backdrop: 'royal_rays',
    burst: 'explode',
    durationSec: 1.85,
  },
  bomb_trail: {
    kicker: 'ARSENAL TÁTICO DE CAUDA',
    title: 'RASTRO EXPLOSIVO!',
    tags: ['💣 Micro-Bombas', '💥 Detona Perseguidores', '🪙 Gera Espólio'],
    primary: '#fb7185',
    secondary: '#f97316',
    accent: '#fef08a',
    bgStart: 'rgba(15,23,42,0.95)',
    bgMid: 'rgba(136,19,55,0.9)',
    bgEnd: 'rgba(124,45,18,0.92)',
    emojis: ['💣', '💥', '🔥', '⚠️'],
    backdrop: 'hazard_blast',
    burst: 'explode',
    durationSec: 1.75,
  },
  vampire_bite: {
    kicker: 'ECLIPSE SANGUÍNEO ATIVADO',
    title: 'MORDIDA VAMPÍRICA!',
    tags: ['🧛 Feixes Carmesim', '🩸 Drena Massa Rival', '🦇 Asas & Presas'],
    primary: '#e11d48',
    secondary: '#c084fc',
    accent: '#fecdd3',
    bgStart: 'rgba(15,23,42,0.95)',
    bgMid: 'rgba(136,19,55,0.92)',
    bgEnd: 'rgba(88,28,135,0.92)',
    emojis: ['🧛', '🩸', '🦇', '💜'],
    backdrop: 'crimson_beams',
    burst: 'implode',
    durationSec: 1.85,
  },
  prism_wall: {
    kicker: 'CRISTALIZAÇÃO LASER DE RASTRO',
    title: 'BARREIRA PRISMA!',
    tags: ['💎 Muralha Sólida', '🧱 Prende Rivais', '✨ Dura 3,5s em Campo'],
    primary: '#2dd4bf',
    secondary: '#38bdf8',
    accent: '#ccfbf1',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(19,78,74,0.9)',
    bgEnd: 'rgba(12,74,110,0.92)',
    emojis: ['💎', '✨', '🔷', '💠'],
    backdrop: 'prism_refract',
    burst: 'explode',
    durationSec: 1.75,
  },
  black_hole: {
    kicker: 'SINGULARIDADE GRAVITACIONAL',
    title: 'BURACO NEGRO!',
    tags: ['🕳️ Vórtice Extremo', '✨ Suga Orbes & Gemas', '🌀 Puxa Rivais'],
    primary: '#a855f7',
    secondary: '#6366f1',
    accent: '#f3e8ff',
    bgStart: 'rgba(2,6,23,0.97)',
    bgMid: 'rgba(59,7,100,0.94)',
    bgEnd: 'rgba(30,27,75,0.96)',
    emojis: ['🕳️', '🟣', '✨', '🌌'],
    backdrop: 'gravity_well',
    burst: 'implode',
    durationSec: 1.85,
  },
  chrono_field: {
    kicker: 'DILAÇÃO DO ESPAÇO-TEMPO',
    title: 'BOLHA TEMPORAL!',
    tags: ['⏳ Rivais -55% Vel.', '⚡ +Agilidade Própria', '🌀 Campo 10s'],
    primary: '#22d3ee',
    secondary: '#a78bfa',
    accent: '#ecfeff',
    bgStart: 'rgba(2,6,23,0.94)',
    bgMid: 'rgba(22,78,99,0.9)',
    bgEnd: 'rgba(76,29,149,0.92)',
    emojis: ['⏳', '🕰️', '✨', '💠'],
    backdrop: 'chrono_dial',
    burst: 'spiral',
    durationSec: 1.8,
  },
  stealth_cloak: {
    kicker: 'CAMUFLAGEM ÓPTICA NINJA',
    title: 'CAMALEÃO NINJA!',
    tags: ['🦎 88% Translúcido', '🗺️ Some do Minimapa', '⚡ +15% Velocidade'],
    primary: '#10b981',
    secondary: '#64748b',
    accent: '#d1fae5',
    bgStart: 'rgba(2,6,23,0.95)',
    bgMid: 'rgba(6,78,59,0.88)',
    bgEnd: 'rgba(30,41,59,0.94)',
    emojis: ['🦎', '🥷', '💨', '✨'],
    backdrop: 'ninja_slash',
    burst: 'slash',
    durationSec: 1.75,
  },
  reverse_polarity: {
    kicker: 'EXPULSÃO ELETROMAGNÉTICA ATIVA',
    title: 'POLARIDADE REVERSA!',
    tags: ['🧲 Repele Orbes Rivais', '⚡ Ondas de Choque', '💎 Sabota Coleta'],
    primary: '#fb7185',
    secondary: '#38bdf8',
    accent: '#e0f2fe',
    bgStart: 'rgba(15,23,42,0.95)',
    bgMid: 'rgba(136,19,55,0.88)',
    bgEnd: 'rgba(12,74,110,0.92)',
    emojis: ['🧲', '⚡', '💥', '🔷'],
    backdrop: 'polarity_repel',
    burst: 'explode',
    durationSec: 1.8,
  },
}

const RADIAL_SHARDS = Array.from({ length: 14 }, (_, i) => {
  const angle = (i / 14) * Math.PI * 2 + (i % 3) * 0.12
  const distVw = 28 + (i % 4) * 7.5
  const distVh = 24 + (i % 3) * 7.5
  const kinds = ['streak', 'diamond', 'orb', 'emoji'] as const
  return {
    id: i,
    txVw: Math.cos(angle) * distVw,
    tyVh: Math.sin(angle) * distVh,
    rotStart: (angle * 180) / Math.PI,
    rotDelta: (i % 2 === 0 ? 1 : -1) * (95 + (i % 3) * 35),
    scalePeak: 0.95 + (i % 3) * 0.2,
    delay: 0.08 + (i % 4) * 0.06,
    dur: 1.35 + (i % 3) * 0.18,
    kind: kinds[i % kinds.length],
    size: 16 + (i % 3) * 5,
  }
})

const RADIAL_BEAMS = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  angle: i * 36,
  delay: 0.05 + (i % 3) * 0.05,
  isPrimary: i % 2 === 0,
}))

const CenterpieceEmblem: React.FC<{
  powerId: SnakeUniversalCinematicPowerId
  spec: PowerCinematicSpec
  isRevive: boolean
}> = ({ powerId, spec, isRevive }) => {
  if (isRevive && powerId === 'second_chance') {
    return (
      <svg viewBox="0 0 360 260" className="w-full h-auto drop-shadow-[0_0_36px_rgba(251,113,133,0.9)]" aria-hidden="true">
        <defs>
          <linearGradient id="revive-heart-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#fda4af" />
            <stop offset="100%" stopColor="#e11d48" />
          </linearGradient>
        </defs>
        {/* Angelic Rebirth Wings */}
        <path d="M168 140 C115 98, 48 64, 12 72 C46 112, 92 142, 152 156 Z" fill="#fef08a" opacity="0.82" />
        <path d="M192 140 C245 98, 312 64, 348 72 C314 112, 268 142, 208 156 Z" fill="#fef08a" opacity="0.82" />
        <path d="M168 158 C122 140, 68 122, 34 136 C72 162, 118 176, 156 174 Z" fill="#fda4af" opacity="0.78" />
        <path d="M192 158 C238 140, 292 122, 326 136 C288 162, 242 176, 204 174 Z" fill="#fda4af" opacity="0.78" />
        {/* Core Heart */}
        <path
          d="M180 212 C180 212 114 166 114 118 C114 92 135 76 156 76 C170 76 177 84 180 92 C183 84 190 76 204 76 C225 76 246 92 246 118 C246 166 180 212 180 212 Z"
          fill="url(#revive-heart-grad)"
          stroke="#ffffff"
          strokeWidth="3"
        />
      </svg>
    )
  }

  switch (powerId) {
    case 'shield':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_32px_rgba(34,211,238,0.85)]" aria-hidden="true">
          <polygon
            points="160,24 276,92 276,228 160,296 44,228 44,92"
            fill="none"
            stroke="#22d3ee"
            strokeWidth="4"
            strokeDasharray="18 10"
            opacity="0.85"
          />
          <polygon
            points="160,52 252,106 252,214 160,268 68,214 68,106"
            fill="rgba(34,211,238,0.14)"
            stroke="#e0f2fe"
            strokeWidth="3"
          />
          <path
            d="M160 88 L216 114 V162 C216 198 192 224 160 236 C128 224 104 198 104 162 V114 Z"
            fill="rgba(59,130,246,0.28)"
            stroke="#ffffff"
            strokeWidth="3.5"
          />
        </svg>
      )
    case 'magnet':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_32px_rgba(167,139,250,0.88)]" aria-hidden="true">
          <circle cx="160" cy="160" r="126" fill="none" stroke="#e879f9" strokeWidth="2.5" strokeDasharray="10 14" opacity="0.72" />
          <circle cx="160" cy="160" r="94" fill="none" stroke="#a78bfa" strokeWidth="3" strokeDasharray="24 10" opacity="0.85" />
          <path
            d="M108 112 V168 A52 52 0 0 0 212 168 V112"
            fill="none"
            stroke="#e879f9"
            strokeWidth="22"
            strokeLinecap="round"
            opacity="0.82"
          />
          <path
            d="M108 112 V168 A52 52 0 0 0 212 168 V112"
            fill="none"
            stroke="#ffffff"
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.85"
          />
        </svg>
      )
    case 'ghost':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_30px_rgba(129,140,248,0.85)]" aria-hidden="true">
          <path
            d="M94 236 V146 C94 98 122 64 160 64 C198 64 226 98 226 146 V236 L202 214 L180 236 L160 214 L140 236 L118 214 Z"
            fill="rgba(129,140,248,0.28)"
            stroke="#e0e7ff"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="138" cy="138" r="11" fill="#34d399" />
          <circle cx="182" cy="138" r="11" fill="#34d399" />
        </svg>
      )
    case 'turbo':
      return (
        <svg viewBox="0 0 360 260" className="w-full h-auto drop-shadow-[0_0_32px_rgba(56,189,248,0.9)]" aria-hidden="true">
          <path d="M24 130 L260 56 L220 130 L260 204 Z" fill="rgba(56,189,248,0.25)" stroke="#38bdf8" strokeWidth="3.5" />
          <path d="M74 130 L292 80 L256 130 L292 180 Z" fill="rgba(244,114,182,0.26)" stroke="#fef08a" strokeWidth="3" />
          <path d="M130 130 L332 104 L296 130 L332 156 Z" fill="#ffffff" opacity="0.82" />
        </svg>
      )
    case 'freeze':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_34px_rgba(125,211,252,0.9)]" aria-hidden="true">
          <g stroke="#e0f2fe" strokeWidth="5" strokeLinecap="round">
            <line x1="160" y1="28" x2="160" y2="292" />
            <line x1="46" y1="94" x2="274" y2="226" />
            <line x1="274" y1="94" x2="46" y2="226" />
            <path d="M138 62 L160 84 L182 62 M138 258 L160 236 L182 258" fill="none" />
            <path d="M70 134 L96 124 L84 98 M250 186 L224 196 L236 222" fill="none" />
            <path d="M236 98 L224 124 L250 134 M84 222 L96 196 L70 186" fill="none" />
          </g>
          <polygon points="160,118 196,139 196,181 160,202 124,181 124,139" fill="rgba(125,211,252,0.34)" stroke="#ffffff" strokeWidth="3" />
        </svg>
      )
    case 'second_chance':
      return (
        <svg viewBox="0 0 600 220" className="w-full h-auto drop-shadow-[0_0_26px_rgba(251,113,133,0.9)]" aria-hidden="true">
          <motion.path
            d="M 10 115 L 185 115 L 218 115 L 240 62 L 266 176 L 292 34 L 318 158 L 340 115 L 590 115"
            fill="none"
            stroke="#fb7185"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity="0.45"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.55, ease: 'easeOut' }}
          />
          <motion.path
            d="M 10 115 L 185 115 L 218 115 L 240 62 L 266 176 L 292 34 L 318 158 L 340 115 L 590 115"
            fill="none"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
          />
        </svg>
      )
    case 'teleport':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_36px_rgba(232,121,249,0.9)]" aria-hidden="true">
          <circle cx="160" cy="160" r="128" fill="none" stroke="#e879f9" strokeWidth="4" strokeDasharray="24 12" />
          <circle cx="160" cy="160" r="96" fill="none" stroke="#22d3ee" strokeWidth="4" strokeDasharray="16 12" />
          <circle cx="160" cy="160" r="64" fill="rgba(232,121,249,0.22)" stroke="#ffffff" strokeWidth="3" />
          <path d="M160 72 L176 144 L248 160 L176 176 L160 248 L144 176 L72 160 L144 144 Z" fill="#ffffff" opacity="0.82" />
        </svg>
      )
    case 'split':
      return (
        <svg viewBox="0 0 520 260" className="w-full h-auto drop-shadow-[0_0_30px_rgba(52,211,153,0.9)]" aria-hidden="true">
          <motion.path
            d="M 260 210 C 260 150, 170 150, 110 86 C 85 60, 56 54, 34 62"
            fill="none"
            stroke="#34d399"
            strokeWidth="14"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          />
          <motion.path
            d="M 260 210 C 260 150, 350 150, 410 86 C 435 60, 464 54, 486 62"
            fill="none"
            stroke="#22d3ee"
            strokeWidth="14"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.45, ease: 'easeOut' }}
          />
          <circle cx="42" cy="62" r="14" fill="#d1fae5" />
          <circle cx="478" cy="62" r="14" fill="#cffafe" />
        </svg>
      )
    case 'hurricane':
      return (
        <svg viewBox="0 0 340 340" className="w-full h-auto drop-shadow-[0_0_34px_rgba(56,189,248,0.9)]" aria-hidden="true">
          <circle cx="170" cy="170" r="138" fill="none" stroke="#38bdf8" strokeWidth="3.5" strokeDasharray="18 14" opacity="0.82" />
          <path d="M170 170 C170 120 228 96 266 138 C294 168 282 232 228 258" fill="none" stroke="#7dd3fc" strokeWidth="9" strokeLinecap="round" opacity="0.9" />
          <path d="M170 170 C170 220 112 244 74 202 C46 172 58 108 112 82" fill="none" stroke="#a78bfa" strokeWidth="8.5" strokeLinecap="round" opacity="0.86" />
          <g fill="none" stroke="#e0f2fe" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M156 50 L170 30 L184 50" />
            <path d="M290 156 L310 170 L290 184" />
            <path d="M184 290 L170 310 L156 290" />
            <path d="M50 184 L30 170 L50 156" />
          </g>
          <circle cx="170" cy="170" r="24" fill="#e0f2fe" opacity="0.92" />
        </svg>
      )
    case 'phoenix':
      return (
        <svg viewBox="0 0 460 240" className="w-full h-auto drop-shadow-[0_0_34px_rgba(251,146,60,0.9)]" aria-hidden="true">
          <path d="M220 144 C166 106, 92 48, 22 40 C60 88, 114 122, 186 146 Z" fill="#fb923c" opacity="0.88" />
          <path d="M240 144 C294 106, 368 48, 438 40 C400 88, 346 122, 274 146 Z" fill="#fb923c" opacity="0.88" />
          <path d="M230 34 L252 112 L230 186 L208 112 Z" fill="#fef08a" />
        </svg>
      )
    case 'dominance':
      return (
        <svg viewBox="0 0 360 260" className="w-full h-auto drop-shadow-[0_0_38px_rgba(250,204,21,0.95)]" aria-hidden="true">
          <defs>
            <linearGradient id="dom-crown-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="40%" stopColor="#fef08a" />
              <stop offset="100%" stopColor="#f59e0b" />
            </linearGradient>
          </defs>
          <path
            d="M54 196 L38 84 L118 134 L180 46 L242 134 L322 84 L306 196 Z"
            fill="url(#dom-crown-grad)"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <rect x="54" y="198" width="252" height="24" rx="10" fill="#fb923c" stroke="#fef08a" strokeWidth="3" />
          <circle cx="180" cy="46" r="10" fill="#ffffff" />
          <circle cx="38" cy="84" r="8" fill="#fef08a" />
          <circle cx="322" cy="84" r="8" fill="#fef08a" />
        </svg>
      )
    case 'bomb_trail':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_32px_rgba(251,113,133,0.9)]" aria-hidden="true">
          <polygon
            points="160,18 190,104 276,68 228,144 306,184 218,200 246,284 168,230 120,298 118,210 34,226 98,162 28,108 116,120 104,34"
            fill="rgba(249,115,22,0.34)"
            stroke="#fef08a"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <circle cx="160" cy="170" r="52" fill="#1e293b" stroke="#fb7185" strokeWidth="4" />
          <path d="M188 122 C202 96 226 90 244 98" fill="none" stroke="#fde047" strokeWidth="6" strokeLinecap="round" />
          <circle cx="248" cy="98" r="12" fill="#fef08a" />
        </svg>
      )
    case 'vampire_bite':
      return (
        <svg viewBox="0 0 420 300" className="w-full h-auto drop-shadow-[0_0_38px_rgba(225,29,72,0.92)]" aria-hidden="true">
          <defs>
            <linearGradient id="vamp-wing-grad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#e11d48" />
              <stop offset="100%" stopColor="#7e22ce" />
            </linearGradient>
          </defs>
          {/* Gothic bat wings flanking blood-moon eclipse */}
          <path d="M160 144 C112 96, 48 62, 12 72 C46 112, 82 132, 62 170 C98 158, 124 168, 152 184 Z" fill="url(#vamp-wing-grad)" stroke="#fda4af" strokeWidth="3" opacity="0.9" />
          <path d="M260 144 C308 96, 372 62, 408 72 C374 112, 338 132, 358 170 C322 158, 296 168, 268 184 Z" fill="url(#vamp-wing-grad)" stroke="#fda4af" strokeWidth="3" opacity="0.9" />
          <circle cx="210" cy="144" r="94" fill="rgba(136,19,55,0.42)" stroke="#c084fc" strokeWidth="3.5" strokeDasharray="16 10" />
          <circle cx="210" cy="144" r="74" fill="rgba(225,29,72,0.28)" stroke="#fda4af" strokeWidth="3.5" />
          {/* Razor fangs */}
          <path d="M158 92 L180 202 L202 104 Z" fill="#ffffff" stroke="#fb7185" strokeWidth="3" strokeLinejoin="round" />
          <path d="M262 92 L240 202 L218 104 Z" fill="#ffffff" stroke="#fb7185" strokeWidth="3" strokeLinejoin="round" />
          {/* Glowing blood drops */}
          <path d="M180 212 C180 212 190 228 190 236 A10 10 0 1 1 170 236 C170 228 180 212 180 212 Z" fill="#fb7185" stroke="#ffffff" strokeWidth="2" />
          <path d="M240 212 C240 212 250 228 250 236 A10 10 0 1 1 230 236 C230 228 240 212 240 212 Z" fill="#fb7185" stroke="#ffffff" strokeWidth="2" />
        </svg>
      )
    case 'prism_wall':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_34px_rgba(45,212,191,0.9)]" aria-hidden="true">
          <polygon points="160,26 276,130 160,294 44,130" fill="rgba(45,212,191,0.25)" stroke="#ffffff" strokeWidth="4" />
          <polygon points="160,26 218,130 160,294 102,130" fill="rgba(56,189,248,0.28)" stroke="#99f6e4" strokeWidth="2.5" />
          <line x1="44" y1="130" x2="276" y2="130" stroke="#ffffff" strokeWidth="3" opacity="0.85" />
        </svg>
      )
    case 'black_hole':
      return (
        <svg viewBox="0 0 360 360" className="w-full h-auto drop-shadow-[0_0_40px_rgba(168,85,247,0.95)]" aria-hidden="true">
          <ellipse cx="180" cy="180" rx="154" ry="52" transform="rotate(-18 180 180)" fill="none" stroke="#c084fc" strokeWidth="6" opacity="0.88" />
          <ellipse cx="180" cy="180" rx="124" ry="38" transform="rotate(14 180 180)" fill="none" stroke="#818cf8" strokeWidth="4" opacity="0.8" />
          <circle cx="180" cy="180" r="66" fill="#020617" stroke="#e9d5ff" strokeWidth="5" />
          <circle cx="180" cy="180" r="82" fill="none" stroke="#a855f7" strokeWidth="3" strokeDasharray="16 10" />
        </svg>
      )
    case 'chrono_field':
      return (
        <svg viewBox="0 0 320 320" className="w-full h-auto drop-shadow-[0_0_32px_rgba(34,211,238,0.9)]" aria-hidden="true">
          <circle cx="160" cy="160" r="126" fill="rgba(34,211,238,0.12)" stroke="#22d3ee" strokeWidth="4" />
          <circle cx="160" cy="160" r="102" fill="none" stroke="#a78bfa" strokeWidth="3" strokeDasharray="12 10" />
          <line x1="160" y1="160" x2="160" y2="76" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" />
          <line x1="160" y1="160" x2="226" y2="188" stroke="#a78bfa" strokeWidth="5" strokeLinecap="round" />
          <circle cx="160" cy="160" r="10" fill="#ffffff" />
        </svg>
      )
    case 'stealth_cloak':
      return (
        <svg viewBox="0 0 480 280" className="w-full h-auto drop-shadow-[0_0_28px_rgba(16,185,129,0.85)]" aria-hidden="true">
          <motion.path
            d="M 40 230 L 210 135 L 440 45"
            fill="none"
            stroke="#10b981"
            strokeWidth="12"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.34, ease: 'easeOut' }}
          />
          <motion.path
            d="M 40 230 L 210 135 L 440 45"
            fill="none"
            stroke="#ffffff"
            strokeWidth="4"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.32, ease: 'easeOut' }}
          />
          <motion.path
            d="M 60 55 L 245 145 L 420 228"
            fill="none"
            stroke="#34d399"
            strokeWidth="8"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.38, delay: 0.08, ease: 'easeOut' }}
          />
        </svg>
      )
    case 'reverse_polarity':
      return (
        <svg viewBox="0 0 360 360" className="w-full h-auto drop-shadow-[0_0_36px_rgba(251,113,133,0.9)]" aria-hidden="true">
          <circle cx="180" cy="180" r="148" fill="none" stroke="#38bdf8" strokeWidth="3.5" strokeDasharray="16 12" opacity="0.86" />
          <circle cx="180" cy="180" r="114" fill="rgba(251,113,133,0.1)" stroke="#fb7185" strokeWidth="4" strokeDasharray="24 10" opacity="0.92" />
          {/* Dual magnetic flux loops */}
          <path d="M126 174 C70 120 70 240 126 226" fill="none" stroke="#38bdf8" strokeWidth="4" opacity="0.8" />
          <path d="M234 174 C290 120 290 240 234 226" fill="none" stroke="#fb7185" strokeWidth="4" opacity="0.8" />
          {/* Horseshoe polarity core */}
          <path d="M124 230 V168 A56 56 0 0 1 236 168 V230" fill="none" stroke="#fb7185" strokeWidth="22" strokeLinecap="round" opacity="0.88" />
          <path d="M124 230 V168 A56 56 0 0 1 236 168 V230" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.9" />
          <rect x="111" y="216" width="26" height="26" rx="6" fill="#38bdf8" stroke="#ffffff" strokeWidth="2.5" />
          <rect x="223" y="216" width="26" height="26" rx="6" fill="#fb7185" stroke="#ffffff" strokeWidth="2.5" />
          {/* Outward repulsion vectors */}
          <g fill="none" stroke="#e0f2fe" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M56 112 L34 90 L66 86 M34 90 L82 128" />
            <path d="M304 112 L326 90 L294 86 M326 90 L278 128" />
            <path d="M56 248 L34 270 L66 274 M34 270 L82 232" />
            <path d="M304 248 L326 270 L294 274 M326 270 L278 232" />
          </g>
        </svg>
      )
  }
  return null
}

/**
 * Full-screen GPU-composited cinematic overlay supporting every Snake power (plus Second Chance rebirth).
 * Pointer-events remain disabled so the player keeps full steering & turbo control in live matches.
 */
export const SnakeUniversalPowerCinematic: React.FC<SnakeUniversalPowerCinematicProps> = React.memo(
  ({ cinematic }) => {
    const prefersReduced = useReducedMotion()
    const spec = cinematic ? POWER_SPECS[cinematic.powerId] : null
    const isRevive = Boolean(cinematic?.variant === 'revive' && cinematic.powerId === 'second_chance')

    return (
      <div className="pointer-events-none fixed inset-0 z-[38] overflow-hidden select-none">
        <AnimatePresence>
          {cinematic && spec && (
            <motion.div
              key={cinematic.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0"
            >
              {/* 1. Rich Edge-Safe Chromatic Aura (center stays clear, vibrant edges, smooth slow fade) */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={prefersReduced ? { opacity: [0, 0.35, 0] } : { opacity: [0, 0.62, 0.42, 0] }}
                transition={{
                  duration: 1.55,
                  times: [0, 0.25, 0.62, 1],
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="absolute inset-0"
                style={{
                  background: `radial-gradient(circle at 50% 50%, transparent 32%, ${spec.primary}6e 68%, ${spec.secondary}88 100%)`,
                }}
              />

              {/* 2. Vivid Colored Edge Vignette */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 0.96, 0.72, 0] }}
                transition={{ duration: 2.15, times: [0, 0.22, 0.66, 1], ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
                style={{
                  boxShadow: `inset 0 0 165px ${spec.primary}a8, inset 0 0 60px ${spec.secondary}90`,
                }}
              />

              {!prefersReduced && (
                <>
                  {/* 3. Thematic Backdrop Layer */}
                  {spec.backdrop === 'hazard_blast' && (
                    <>
                      <motion.div
                        initial={{ opacity: 0, y: -16 }}
                        animate={{ opacity: [0, 0.9, 0.75, 0], y: [-16, 0, 0, -10] }}
                        transition={{ duration: 1.9, times: [0, 0.2, 0.72, 1], ease: 'easeOut' }}
                        className="absolute inset-x-0 top-0 h-3.5"
                        style={{
                          background:
                            'repeating-linear-gradient(135deg, #facc15 0 16px, #0f172a 16px 32px)',
                        }}
                      />
                      <motion.div
                        initial={{ opacity: 0, y: 16 }}
                        animate={{ opacity: [0, 0.9, 0.75, 0], y: [16, 0, 0, 10] }}
                        transition={{ duration: 1.9, times: [0, 0.2, 0.72, 1], ease: 'easeOut' }}
                        className="absolute inset-x-0 bottom-0 h-3.5"
                        style={{
                          background:
                            'repeating-linear-gradient(135deg, #facc15 0 16px, #0f172a 16px 32px)',
                        }}
                      />
                    </>
                  )}

                  {(spec.backdrop === 'mach_lines' ||
                    spec.backdrop === 'royal_rays' ||
                    spec.backdrop === 'solar_blaze' ||
                    spec.backdrop === 'prism_refract' ||
                    spec.backdrop === 'polarity_repel') && (
                    <motion.div
                      initial={{ opacity: 0, scale: 0.55, rotate: -8 }}
                      animate={{ opacity: [0, 0.72, 0.45, 0], scale: [0.55, 1.12, 1.38, 1.55], rotate: 14 }}
                      transition={{ duration: 1.7, times: [0, 0.24, 0.62, 1], ease: [0.22, 1, 0.36, 1] }}
                      className="absolute -inset-16"
                      style={{
                        background: `repeating-conic-gradient(from 0deg at 50% 50%, ${spec.accent}6e 0deg 3deg, ${spec.primary}4a 3deg 8deg, transparent 8deg 22.5deg)`,
                        maskImage: 'radial-gradient(circle at center, transparent 34%, black 72%, transparent 98%)',
                        WebkitMaskImage:
                          'radial-gradient(circle at center, transparent 34%, black 72%, transparent 98%)',
                      }}
                    />
                  )}

                  {spec.backdrop === 'polarity_repel' &&
                    [0, 1].map(waveIdx => (
                      <motion.div
                        key={`polarity-repel-wave-${waveIdx}`}
                        initial={{ opacity: 0, scale: 0.25 }}
                        animate={{ opacity: [0, 0.88, 0], scale: [0.25, 1.05, 1.62] }}
                        transition={{
                          duration: 1.32,
                          delay: waveIdx * 0.2,
                          times: [0, 0.24, 1],
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(76vw,620px)] h-[min(76vw,620px)] rounded-full border-[3.5px]"
                        style={{
                          borderColor: waveIdx === 0 ? spec.secondary : spec.primary,
                          boxShadow: `0 0 32px ${waveIdx === 0 ? spec.secondary : spec.primary}66`,
                        }}
                      />
                    ))}

                  {spec.backdrop === 'crimson_beams' && (
                    <>
                      <motion.div
                        initial={{ opacity: 0, scale: 1.4, rotate: 0 }}
                        animate={{
                          opacity: [0, 0.82, 0.45, 0],
                          scale: [1.4, 1.0, 0.72],
                          rotate: -120,
                        }}
                        transition={{ duration: 1.7, times: [0, 0.25, 0.65, 1], ease: [0.16, 1, 0.3, 1] }}
                        className="absolute -inset-16"
                        style={{
                          background: `conic-gradient(from 0deg at 50% 50%, transparent 0deg, ${spec.primary}80 55deg, transparent 140deg, ${spec.secondary}70 220deg, transparent 360deg)`,
                          maskImage: 'radial-gradient(circle at center, transparent 28%, black 66%, transparent 96%)',
                          WebkitMaskImage:
                            'radial-gradient(circle at center, transparent 28%, black 66%, transparent 96%)',
                        }}
                      />
                      {[0, 1].map(ringIdx => (
                        <motion.div
                          key={`vampire-eclipse-ring-${ringIdx}`}
                          initial={{ opacity: 0, scale: ringIdx === 0 ? 1.65 : 0.3 }}
                          animate={{
                            opacity: [0, 0.85, 0],
                            scale: ringIdx === 0 ? [1.65, 0.55] : [0.3, 1.48],
                          }}
                          transition={{
                            duration: 1.38,
                            delay: ringIdx * 0.14,
                            ease: [0.16, 1, 0.3, 1],
                          }}
                          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(74vw,600px)] h-[min(74vw,600px)] rounded-full border-[3px]"
                          style={{
                            borderColor: ringIdx === 0 ? spec.primary : spec.secondary,
                            boxShadow: `0 0 36px ${spec.primary}77`,
                          }}
                        />
                      ))}
                    </>
                  )}

                  {(spec.backdrop === 'vortex_pull' ||
                    spec.backdrop === 'warp_tunnel' ||
                    spec.backdrop === 'cyclone_spin' ||
                    spec.backdrop === 'gravity_well' ||
                    spec.backdrop === 'chrono_dial') && (
                    <motion.div
                      initial={{ opacity: 0, scale: spec.burst === 'implode' ? 1.38 : 0.48, rotate: 0 }}
                      animate={{
                        opacity: [0, 0.78, 0.52, 0],
                        scale: spec.burst === 'implode' ? [1.38, 0.95, 0.62] : [0.48, 1.12, 1.48],
                        rotate: spec.burst === 'implode' ? -150 : 185,
                      }}
                      transition={{ duration: 1.75, times: [0, 0.24, 0.64, 1], ease: [0.16, 1, 0.3, 1] }}
                      className="absolute -inset-20"
                      style={{
                        background: `conic-gradient(from 0deg at 50% 50%, transparent 0deg, ${spec.primary}7a 75deg, transparent 160deg, ${spec.secondary}68 245deg, transparent 360deg)`,
                        maskImage: 'radial-gradient(circle at center, transparent 30%, black 68%, transparent 96%)',
                        WebkitMaskImage:
                          'radial-gradient(circle at center, transparent 30%, black 68%, transparent 96%)',
                      }}
                    />
                  )}

                  {spec.backdrop === 'cyclone_spin' &&
                    [0, 1, 2].map(waveIdx => (
                      <motion.div
                        key={`cyclone-expel-wave-${waveIdx}`}
                        initial={{ opacity: 0, scale: 0.22 }}
                        animate={{ opacity: [0, 0.85, 0], scale: [0.22, 1.05, 1.56] }}
                        transition={{
                          duration: 1.35,
                          delay: waveIdx * 0.16,
                          times: [0, 0.24, 1],
                          ease: [0.16, 1, 0.3, 1],
                        }}
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(78vw,640px)] h-[min(78vw,640px)] rounded-full border-[3px]"
                        style={{
                          borderColor: waveIdx % 2 === 0 ? spec.primary : spec.accent,
                          boxShadow: `0 0 28px ${spec.primary}66`,
                        }}
                      />
                    ))}

                  {(spec.backdrop === 'holo_scan' || spec.backdrop === 'spectral_mist' || spec.backdrop === 'hex_grid') && (
                    <motion.div
                      initial={{ opacity: 0, y: '-20%' }}
                      animate={{ opacity: [0, 0.68, 0], y: ['-20%', '105%'] }}
                      transition={{ duration: 1.55, ease: 'easeInOut' }}
                      className="absolute inset-x-0 h-32"
                      style={{
                        background: `linear-gradient(180deg, transparent 0%, ${spec.primary}72 50%, transparent 100%)`,
                      }}
                    />
                  )}

                  {/* 4. Radial Energy Beams (vivid & smooth) */}
                  {RADIAL_BEAMS.map(beam => (
                    <motion.div
                      key={`upwr-beam-${beam.id}`}
                      initial={{
                        opacity: 0,
                        scaleX: spec.burst === 'implode' ? 1.4 : 0.28,
                      }}
                      animate={{
                        opacity: [0, beam.isPrimary ? 0.85 : 0.62, 0],
                        scaleX: spec.burst === 'implode' ? [1.4, 0.65, 0.22] : [0.28, 1.24, 1.6],
                      }}
                      transition={{ duration: 1.28, delay: beam.delay, ease: [0.22, 1, 0.36, 1] }}
                      style={{
                        transform: `rotate(${beam.angle}deg)`,
                        background: `linear-gradient(90deg, transparent 14%, ${
                          beam.isPrimary ? spec.primary : spec.secondary
                        }dd 50%, ${spec.accent}cc 80%, transparent 100%)`,
                      }}
                      className="absolute left-1/2 top-1/2 w-[66vmax] h-[3px] origin-left rounded-full"
                    />
                  ))}

                  {/* 5. Crisp Shockwave Ring */}
                  <motion.div
                    initial={{ opacity: 0, scale: spec.burst === 'implode' ? 2.4 : 0.22 }}
                    animate={{
                      opacity: [0, 0.92, 0.6, 0],
                      scale: spec.burst === 'implode' ? [2.4, 1.0, 0.22] : [0.22, 1.55, 2.75],
                    }}
                    transition={{ duration: 1.48, times: [0, 0.2, 0.6, 1], ease: [0.22, 1, 0.36, 1] }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[42vmax] h-[42vmax] rounded-full border-[4.5px]"
                    style={{
                      borderColor: spec.primary,
                      boxShadow: `0 0 60px ${spec.primary}cc, inset 0 0 36px ${spec.secondary}88`,
                    }}
                  />

                  {/* 6. Rich Vector Centerpiece Emblem */}
                  <motion.div
                    initial={{ opacity: 0, scale: 0.45, rotate: -8 }}
                    animate={{
                      opacity: [0, 0.88, 0.72, 0],
                      scale: [0.45, 1.02, 1.12, 1.22],
                      rotate: [-8, 0, 4, 8],
                    }}
                    transition={{ duration: 1.85, times: [0, 0.26, 0.68, 1], ease: [0.22, 1, 0.36, 1] }}
                    className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[min(70vw,390px)] max-h-[46vh] flex items-center justify-center"
                  >
                    <CenterpieceEmblem powerId={cinematic.powerId} spec={spec} isRevive={isRevive} />
                  </motion.div>

                  {/* 7. 360° Thematic Shards & Arcade Particles */}
                  {RADIAL_SHARDS.map(shard => {
                    const color =
                      shard.id % 3 === 0 ? spec.accent : shard.id % 2 === 0 ? spec.primary : spec.secondary
                    const startX = spec.burst === 'implode' ? `${shard.txVw}vw` : '0vw'
                    const startY = spec.burst === 'implode' ? `${shard.tyVh}vh` : '0vh'
                    const endX = spec.burst === 'implode' ? '0vw' : `${shard.txVw}vw`
                    const endY = spec.burst === 'implode' ? '0vh' : `${shard.tyVh}vh`

                    return (
                      <motion.div
                        key={`upwr-shard-${shard.id}`}
                        initial={{
                          opacity: 0,
                          x: startX,
                          y: startY,
                          scale: 0.35,
                          rotate: shard.rotStart,
                        }}
                        animate={{
                          opacity: [0, 1, 0.92, 0],
                          x: endX,
                          y: endY,
                          scale: [0.35, shard.scalePeak, 0.6],
                          rotate: shard.rotStart + shard.rotDelta,
                        }}
                        transition={{
                          duration: shard.dur,
                          delay: shard.delay,
                          times: [0, 0.22, 0.68, 1],
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                      >
                        {shard.kind === 'emoji' ? (
                          <span
                            style={{
                              fontSize: shard.size,
                              filter: `drop-shadow(0 0 12px ${color})`,
                            }}
                          >
                            {spec.emojis[shard.id % spec.emojis.length]}
                          </span>
                        ) : shard.kind === 'streak' ? (
                          <div
                            className="rounded-full"
                            style={{
                              width: shard.size * 1.45,
                              height: shard.size * 0.3,
                              background: `linear-gradient(90deg, #ffffff, ${color}, transparent)`,
                              boxShadow: `0 0 16px ${color}`,
                            }}
                          />
                        ) : shard.kind === 'diamond' ? (
                          <div
                            className="rotate-45 rounded-[3px]"
                            style={{
                              width: shard.size * 0.72,
                              height: shard.size * 0.72,
                              background: color,
                              boxShadow: `0 0 14px ${color}`,
                            }}
                          />
                        ) : (
                          <div
                            className="rounded-full"
                            style={{
                              width: shard.size * 0.54,
                              height: shard.size * 0.54,
                              background: color,
                              boxShadow: `0 0 14px ${color}`,
                            }}
                          />
                        )}
                      </motion.div>
                    )
                  })}
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    )
  }
)
